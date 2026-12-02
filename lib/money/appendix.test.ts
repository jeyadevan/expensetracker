/** SPEC Appendix A as executable acceptance tests. */
import { describe, expect, it } from "vitest";
import { compareSnapshots, explain } from "./compare";
import { householdPosition, settledSubtotal } from "./household";
import { generateInsights, BANNED_PRODUCT_TERMS } from "./insights";
import { surplusLadder, protectionGap, horizonOf, DISCLAIMER } from "./ladder";
import { formatINR } from "./paise";
import { A6, FORWARD_RECURRING, WRITTEN_TOTALS } from "@/lib/seed/appendix-a";
import { allLines, ledgerExpenses, ledgerFundFlows, ledgerMonth, ledgerSnapshot, P } from "@/lib/seed/fixtures";

const blockSum = (month: string, block: "commitment" | "house" | "extra") =>
  allLines(ledgerMonth(month))
    .filter((l) => l.block === block)
    .reduce((s, l) => s + P(l.amount), 0);

describe("A.1–A.3 computed vs written totals (§7.4)", () => {
  it.each([
    ["2026-02", 116_800, 13_650, 24_000],
    ["2026-03", 92_600, 15_100, 0],
    ["2026-04", 82_900, 14_600, 0],
  ])("%s computed totals", (m, com, house, extra) => {
    expect(blockSum(m, "commitment")).toBe(P(com));
    expect(blockSum(m, "house")).toBe(P(house));
    expect(blockSum(m, "extra")).toBe(P(extra));
  });
  it("catches the two hand-written errors", () => {
    expect(P(WRITTEN_TOTALS["2026-03"]!.commitment) - blockSum("2026-03", "commitment")).toBe(P(4_000));
    expect(P(WRITTEN_TOTALS["2026-03"]!.house) - blockSum("2026-03", "house")).toBe(P(-100));
    expect(P(WRITTEN_TOTALS["2026-02"]!.commitment)).toBe(blockSum("2026-02", "commitment"));
  });
});

describe("A.5 cash out vs true expense — chits are savings (§6.3)", () => {
  it.each([
    ["2026-02", 154_450, 49_000, 105_450],
    ["2026-03", 107_700, 24_000, 83_700],
    ["2026-04", 97_500, 24_200, 73_300],
  ])("%s", (m, cashOut, chits, trueExpense) => {
    const pos = householdPosition([], ledgerExpenses(m), ledgerFundFlows(m));
    expect(pos.cashOut).toBe(P(cashOut));
    expect(pos.chitSavings).toBe(P(chits));
    expect(pos.expense).toBe(P(trueExpense));
    expect(pos.householdIncome).toBeNull();
    expect(pos.savingsRateBps).toBeNull(); // income not entered → no guess
  });
});

describe("A.4 settled (✓) subtotals", () => {
  const house = (m: string) => ledgerExpenses(m).filter((e) => e.block === "house");
  it("March ₹8,900 and April ₹8,400", () => {
    expect(settledSubtotal(house("2026-03"))).toBe(P(8_900));
    expect(settledSubtotal(house("2026-04"))).toBe(P(8_400));
  });
});

describe("§7 comparison Feb → Mar", () => {
  const c = compareSnapshots(ledgerSnapshot("2026-03"), ledgerSnapshot("2026-02"));
  const row = (k: string) => c.rows.find((r) => r.key === k);

  it("total delta and the waterfall sum exactly", () => {
    expect(c.totalDelta).toBe(P(-46_750));
    expect(c.waterfall.reduce((s, w) => s + w.delta, 0)).toBe(c.totalDelta);
  });
  it("reproduces the line deltas", () => {
    expect(row("fund:jos_chit")?.delta).toBe(P(-25_000));
    expect(row("cat:gifts")!.delta + row("cat:travel")!.delta + row("cat:clothes")!.delta).toBe(P(-24_000));
    expect(row("cat:groceries")?.delta).toBe(P(1_100));
    expect(row("cat:fruits_snacks")?.delta).toBe(P(500));
  });
  it("splits by block", () => {
    expect(c.byBlock.commitment.delta).toBe(P(-24_200));
    expect(c.byBlock.house.delta).toBe(P(1_450));
    expect(c.byBlock.extra.delta).toBe(P(-24_000));
  });
  it("category drift: fruits + snacks merge produces no fake delta", () => {
    expect(row("cat:fruits")).toBeUndefined();
    expect(row("cat:snacks")).toBeUndefined();
    expect(row("cat:fruits_snacks")?.compare).toBe(P(2_000));
  });
  it("classifies", () => {
    expect(row("fund:jos_chit")?.cls).toBe("stopped");
    expect(row("cat:groceries")?.cls).toBe("spike"); // +52%
    expect(row("cat:rent")?.cls).toBe("flat");
  });
  it("explains in one sentence", () => {
    expect(explain(c, formatINR, 2)).toBe("Total fell ₹46,750: Jos Alukkas chit −₹25,000, Gifts −₹16,000.");
  });
  it("normalises per day (Feb 28 vs Mar 31)", () => {
    expect(row("cat:rent")?.compareDaily).toBe(85_714);
    expect(row("cat:rent")?.baseDaily).toBe(77_419);
  });
});

describe("A.6 forward run-rate", () => {
  it("matches 89,100 cash out / 24,200 chit / 64,900 true expense", () => {
    const active = FORWARD_RECURRING.filter((r) => !r.endOn || r.endOn >= "2026-05-01");
    const recurring = active.reduce((s, r) => s + P(r.amount), 0);
    const chit = active.filter((r) => r.fund).reduce((s, r) => s + P(r.amount), 0);
    const house = blockSum("2026-04", "house");
    expect(recurring + house).toBe(P(A6.cashOut));
    expect(chit).toBe(P(A6.chit));
    expect(recurring + house - chit).toBe(P(A6.trueExpense));
    expect(6 * (P(A6.trueExpense) + P(A6.extrasPerMonth))).toBe(P(A6.emergencyTarget6m));
  });
});

describe("§8.2 insight cards on the real ledger", () => {
  const snaps = ["2026-02", "2026-03", "2026-04"].map(ledgerSnapshot);
  const savingsKeys = new Set(["fund:jos_chit", "fund:vm_chit"]);
  const mar = generateInsights({ month: "2026-03", snapshots: snaps.slice(0, 2), savingsKeys, monthlyIncomePaise: null });
  const apr = generateInsights({ month: "2026-04", snapshots: snaps, savingsKeys, monthlyIncomePaise: null });
  const all = [...mar, ...apr];

  it("every card cites at least one computed figure", () => {
    expect(all.length).toBeGreaterThan(3);
    for (const c of all) {
      expect(c.figures.length).toBeGreaterThan(0);
      for (const f of c.figures) expect(typeof f.paise === "number" || typeof f.bps === "number").toBe(true);
      expect(c.body).toMatch(/₹|%/);
    }
  });
  it("no card names a financial product", () => {
    for (const c of all) for (const re of BANNED_PRODUCT_TERMS) expect(`${c.title} ${c.body}`).not.toMatch(re);
  });
  it("finds the ended chit, the freed support payment and creeping electricity", () => {
    expect(mar.find((c) => c.rule === "ended_commitment")?.body).toContain("Jos Alukkas chit (₹25,000/month)");
    expect(apr.find((c) => c.rule === "freed_commitment")?.figures[1]).toEqual({ label: "Per year", paise: P(120_000) });
    expect(apr.find((c) => c.rule === "creeping_cost" && c.title.startsWith("Electricity"))?.body).toContain("Up 17%");
    expect(mar.find((c) => c.rule === "fund_vs_expense")?.figures[0]).toEqual({ label: "Chit savings", paise: P(24_000) });
  });
  it("ranks by rupee impact", () => {
    for (let k = 1; k < apr.length; k++) expect(apr[k - 1]!.impactPaise).toBeGreaterThanOrEqual(apr[k]!.impactPaise);
  });
});

describe("§8.1 surplus ladder + protection gap", () => {
  const policies = [{ kind: "health" as const, coverPaise: null, isEmployerProvided: true, renewalOn: null, linkedFundId: null, status: "active" as const }];

  it("flags employer-only health and missing term life before any investing rung", () => {
    const codes = protectionGap(policies, null, "2026-12-01").map((g) => g.code);
    expect(codes).toContain("NO_TERM_LIFE");
    expect(codes).toContain("EMPLOYER_ONLY_HEALTH");
    const l = surplusLadder({
      today: "2026-12-01",
      surplusPaise: P(50_000),
      policies,
      annualIncomePaise: null,
      emergency: { savedPaise: 0, months: 6, avgMonthlyOutflowPaise: P(71_900) },
      loan: null,
      sinkingShortfalls: [],
      goals: [{ name: "Car", targetDate: "2028-04-01", remainingPaise: P(240_000) }],
      chits: [],
    });
    expect(l.rungs[0]?.key).toBe("protection");
    expect(l.rungs[0]?.status).toBe("gap");
    expect(l.rungs[1]?.lines[0]).toContain("₹4,31,400");
    expect(l.rungs[2]?.status).toBe("not_entered");
    expect(l.rungs[1]?.allocatePaise).toBe(P(50_000));
    expect(l.disclaimer).toBe(DISCLAIMER);
  });

  it("tags a 16-month goal as 1–3 years, not equity", () => {
    expect(horizonOf("2026-12-01", "2028-04-01")).toBe("1to3");
    expect(horizonOf("2026-12-01", "2027-06-01")).toBe("lt1");
    expect(horizonOf("2026-12-01", "2032-06-01")).toBe("5plus");
  });

  it("with income entered, cites 10× annual income", () => {
    const g = protectionGap(policies, P(1_200_000), "2026-12-01").find((x) => x.code === "NO_TERM_LIFE");
    expect(g?.figurePaise).toBe(P(12_000_000));
  });
});
