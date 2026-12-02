import { describe, expect, it } from "vitest";
import { divCeil, divFloor, divRound, formatINR, mulDiv, parsePaise } from "./paise";
import { addMonths, daysInMonth, monthsBetween, startOfWeek } from "./dates";
import { monthAllocation } from "./month";
import { capStatus, capStatuses, evaluateCapAlerts, rolloverCarry, type BudgetLine } from "./caps";
import { weeklyCheck } from "./weekly";

const T = { warnPct: 80, criticalPct: 100 };

describe("paise primitives", () => {
  it("divides integers exactly, including negatives", () => {
    expect(divFloor(7, 2)).toBe(3);
    expect(divFloor(-7, 2)).toBe(-4);
    expect(divCeil(7, 2)).toBe(4);
    expect(divCeil(-7, 2)).toBe(-3);
    expect(divRound(5, 2)).toBe(3);
    expect(divRound(-5, 2)).toBe(-3);
    expect(mulDiv(10_000_000_000, 7, 30)).toBe(2_333_333_333);
  });
  it("parses rupee input without floats", () => {
    expect(parsePaise("1,16,800")).toBe(11_680_000);
    expect(parsePaise("₹ 2100.5")).toBe(210_050);
    expect(parsePaise("0.07")).toBe(7);
    expect(parsePaise("12.345")).toBeNull();
    expect(parsePaise("abc")).toBeNull();
  });
  it("formats with Indian grouping", () => {
    expect(formatINR(11_680_000)).toBe("₹1,16,800");
    expect(formatINR(210_050)).toBe("₹2,100.50");
    expect(formatINR(-400_000)).toBe("−₹4,000");
  });
});

describe("dates", () => {
  it("handles month lengths and month arithmetic", () => {
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2028-02")).toBe(29);
    expect(daysInMonth("2026-12")).toBe(31);
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(monthsBetween("2026-12-01", "2028-03-31")).toBe(15);
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30"); // Sunday → Monday before
  });
});

describe("§4.1 month allocation", () => {
  it("31-day month, mid-month", () => {
    const r = monthAllocation({ month: "2026-12", today: "2026-12-11", allocated: 3_100_000, spentMtd: 1_000_000 });
    expect(r.daysInMonth).toBe(31);
    expect(r.daysElapsed).toBe(11);
    expect(r.daysLeft).toBe(21);
    expect(r.remaining).toBe(2_100_000);
    expect(r.safeToSpendDay).toBe(100_000);
    expect(r.burnRate).toBe(90_909);
    expect(r.projectedEom).toBe(2_818_182);
    expect(r.pace).toBe("on_track");
  });
  it("February has 28 days", () => {
    const r = monthAllocation({ month: "2026-02", today: "2026-02-28", allocated: 2_800_000, spentMtd: 2_800_000 });
    expect(r.daysLeft).toBe(1);
    expect(r.safeToSpendDay).toBe(0);
    expect(r.pace).toBe("on_track");
  });
  it("allocated = 0", () => {
    const r = monthAllocation({ month: "2026-12", today: "2026-12-05", allocated: 0, spentMtd: 0 });
    expect(r.safeToSpendDay).toBe(0);
    expect(r.pace).toBe("on_track");
    const r2 = monthAllocation({ month: "2026-12", today: "2026-12-05", allocated: 0, spentMtd: 100 });
    expect(r2.pace).toBe("over");
  });
  it("spend on day 1 only projects the whole month", () => {
    const r = monthAllocation({ month: "2026-12", today: "2026-12-01", allocated: 3_100_000, spentMtd: 100_000 });
    expect(r.projectedEom).toBe(3_100_000);
    expect(r.pace).toBe("on_track");
    expect(r.safeToSpendDay).toBe(96_774);
  });
  it("spend exceeding allocated → over, safe-to-spend floors at 0", () => {
    const r = monthAllocation({ month: "2026-12", today: "2026-12-20", allocated: 1_000_000, spentMtd: 1_200_000 });
    expect(r.remaining).toBe(-200_000);
    expect(r.safeToSpendDay).toBe(0);
    expect(r.pace).toBe("over");
  });
  it("at_risk band is up to 110%", () => {
    const r = monthAllocation({ month: "2026-11", today: "2026-11-15", allocated: 1_000_000, spentMtd: 540_000 });
    expect(r.projectedEom).toBe(1_080_000);
    expect(r.pace).toBe("at_risk");
  });
  it("a past month is fully elapsed", () => {
    const r = monthAllocation({ month: "2026-02", today: "2026-12-01", allocated: 0, spentMtd: 50 });
    expect(r.daysElapsed).toBe(28);
    expect(r.daysLeft).toBe(0);
  });
});

describe("§4.2 category caps", () => {
  const b: BudgetLine = { categoryId: "eat", capPaise: 200_000, rolloverEnabled: true, carriedInPaise: 50_000 };
  it("rollover carried in raises the effective cap", () => {
    expect(capStatus(b, 0, T).effectiveCap).toBe(250_000);
    expect(capStatus({ ...b, rolloverEnabled: false }, 0, T).effectiveCap).toBe(200_000);
    expect(rolloverCarry(b, 100_000)).toBe(150_000);
    expect(rolloverCarry(b, 400_000)).toBe(0);
  });

  it("80% fires one warn, 100% one critical, re-saving fires nothing more", () => {
    const line: BudgetLine = { categoryId: "eat", capPaise: 100_000, rolloverEnabled: false, carriedInPaise: 0 };
    const keys = new Set<string>();
    const fire = (spent: number) => {
      const a = evaluateCapAlerts(capStatuses([line], new Map([["eat", spent]]), T), "2026-12", keys);
      a.forEach((x) => keys.add(x.dedupeKey));
      return a;
    };
    expect(fire(50_000)).toHaveLength(0);
    const w = fire(80_000);
    expect(w).toHaveLength(1);
    expect(w[0]?.type).toBe("CATEGORY_NEAR_CAP");
    expect(w[0]?.severity).toBe("warn");
    expect(fire(90_000)).toHaveLength(0);
    const c = fire(100_000);
    expect(c).toHaveLength(1);
    expect(c[0]?.type).toBe("CATEGORY_CAP_REACHED");
    expect(capStatus(line, 100_000, T).state).toBe("closed");
    expect(fire(150_000)).toHaveLength(0);
    expect(fire(300_000)).toHaveLength(0);
    // a new month starts fresh
    expect(evaluateCapAlerts(capStatuses([line], new Map([["eat", 80_000]]), T), "2027-01", keys)).toHaveLength(1);
  });

  it("per-category threshold overrides apply", () => {
    const s = capStatus({ categoryId: "x", capPaise: 100, rolloverEnabled: false, carriedInPaise: 0, warnPct: 50 }, 60, T);
    expect(s.state).toBe("near");
  });

  it("sorts by used % descending", () => {
    const lines: BudgetLine[] = [
      { categoryId: "a", capPaise: 100, rolloverEnabled: false, carriedInPaise: 0 },
      { categoryId: "b", capPaise: 100, rolloverEnabled: false, carriedInPaise: 0 },
    ];
    expect(capStatuses(lines, new Map([["a", 10], ["b", 90]]), T).map((s) => s.categoryId)).toEqual(["b", "a"]);
  });
});

describe("§4.3 weekly check", () => {
  it("computes plan, variance, top category, biggest expense and streak", () => {
    const r = weeklyCheck({
      weekStart: "2026-11-30",
      allocated: 3_100_000,
      daysInMonth: 31,
      expenses: [
        { id: "1", categoryId: "groc", amountPaise: 300_000, spentOn: "2026-11-30" },
        { id: "2", categoryId: "eat", amountPaise: 50_000, spentOn: "2026-12-02" },
        { id: "3", categoryId: "groc", amountPaise: 100_000, spentOn: "2026-12-06" },
        { id: "4", categoryId: "eat", amountPaise: 999_999, spentOn: "2026-12-07" }, // next week
      ],
      previousVariances: [10, -5, 0, 20],
    });
    expect(r.weekEnd).toBe("2026-12-06");
    expect(r.plannedWeek).toBe(700_000);
    expect(r.spentWeek).toBe(450_000);
    expect(r.variance).toBe(250_000);
    expect(r.topCategoryId).toBe("groc");
    expect(r.biggestExpense?.id).toBe("1");
    expect(r.streak).toBe(3);
    expect(r.suggestion).toBeNull();
  });
  it("suggests a cut when over plan and resets the streak", () => {
    const r = weeklyCheck({ weekStart: "2026-11-30", allocated: 700_000, daysInMonth: 28, expenses: [{ id: "1", categoryId: "eat", amountPaise: 300_000, spentOn: "2026-12-01" }], previousVariances: [5] });
    expect(r.plannedWeek).toBe(175_000);
    expect(r.streak).toBe(0);
    expect(r.suggestion).toEqual({ categoryId: "eat", cutPaise: 125_000 });
  });
});
