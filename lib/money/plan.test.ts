import { describe, expect, it } from "vitest";
import { crossedMilestones, fundMath, inflatedTarget, raidDelayMonths, type FundLike } from "./funds";
import { distribute, describeDistribution, type WaterfallFund } from "./waterfall";
import { feasibility, monthPlan, recurringPmByFund, requiredPm, type PlanFund } from "./plan";
import { emi, monthsToRepay, purchasePlan, prepaymentSavesMonths } from "./emi";
import { evaluateGoal, goalStreak, shouldAlertOffPace, type GoalContext } from "./goals";
import { formatINR } from "./paise";
import { chitPlan, project } from "./projection";

const today = "2026-12-01";

describe("§5.5 fund math", () => {
  const car: FundLike = { id: "car", kind: "goal", targetPaise: 32_500_000, targetDate: "2028-03-31", savedPaise: 5_000_000, inflationBps: null };
  const steady = (amt: number) => [
    { amountPaise: amt, contributedOn: "2026-09-10" },
    { amountPaise: amt, contributedOn: "2026-10-10" },
    { amountPaise: amt, contributedOn: "2026-11-10" },
    { amountPaise: 999_999_999, contributedOn: "2026-12-01" }, // current month — excluded from actual_pm
  ];

  it("required_pm, actual_pm, ETA, health, slippage", () => {
    const m = fundMath(car, steady(1_800_000), today);
    expect(m.remaining).toBe(27_500_000);
    expect(m.monthsLeft).toBe(15);
    expect(m.requiredPm).toBe(1_833_334);
    expect(m.actualPm).toBe(1_800_000);
    expect(m.health).toBe("at_risk");
    expect(m.eta).toBe("2028-04"); // ceil(275000/18000) = 16 months
    expect(m.slippageMonths).toBe(1);
  });

  it("months_left = 0 divides by 1", () => {
    const m = fundMath({ ...car, targetDate: "2026-12-31" }, [], today);
    expect(m.monthsLeft).toBe(0);
    expect(m.requiredPm).toBe(27_500_000);
  });

  it("target already met", () => {
    const m = fundMath({ ...car, savedPaise: 40_000_000 }, [], today);
    expect(m.health).toBe("done");
    expect(m.requiredPm).toBe(0);
    expect(m.progressBps).toBe(10_000);
  });

  it("actual_pm = 0 → ETA null, off track", () => {
    const m = fundMath(car, [], today);
    expect(m.eta).toBeNull();
    expect(m.slippageMonths).toBeNull();
    expect(m.health).toBe("off_track");
  });

  it("a withdrawal mid-way lowers actual_pm", () => {
    const c = [...steady(1_800_000), { amountPaise: -900_000, contributedOn: "2026-10-20" }];
    expect(fundMath(car, c, today).actualPm).toBe(1_500_000);
    expect(raidDelayMonths(27_500_000, 2_000_000, 1_800_000)).toBe(1);
  });

  it("inflation over 7 years compounds (6% → ×1.5036)", () => {
    // 1.06^7 = 1.503630... → ₹10,00,000 becomes ₹15,03,630.26 → ceil to the paisa
    expect(inflatedTarget(100_000_000, 600, 84)).toBe(150_363_026);
    const m = fundMath({ ...car, targetDate: "2033-12-01", inflationBps: 600 }, [], today);
    expect(m.monthsLeft).toBe(84);
    expect(m.inflatedTarget).toBe(inflatedTarget(32_500_000, 600, 84));
    expect(m.requiredPmReal).toBeGreaterThan(m.requiredPm);
  });

  it("milestones fire once per threshold crossed", () => {
    expect(crossedMilestones(1000, 200, 260)).toEqual([25]);
    expect(crossedMilestones(1000, 240, 760)).toEqual([25, 50, 75]);
    expect(crossedMilestones(1000, 760, 900)).toEqual([]);
    expect(crossedMilestones(1000, 900, 1000)).toEqual([100]);
  });
});

describe("§5.4 funding waterfall", () => {
  const base = { status: "active" as const, savedPaise: 0, monthlyCapPaise: null, contributedThisMonth: 0 };
  const funds: WaterfallFund[] = [
    { ...base, id: "car", name: "Car", kind: "goal", priority: 1, targetPaise: 10_000_000, targetDate: "2028-01-01" },
    { ...base, id: "house", name: "House", kind: "goal", priority: 2, targetPaise: 90_000_000, targetDate: "2032-01-01" },
    { ...base, id: "ins", name: "Vehicle Insurance", kind: "sinking", priority: 9, targetPaise: 1_500_000, targetDate: "2027-02-01" },
    { ...base, id: "em", name: "Emergency", kind: "emergency", priority: 1, targetPaise: null, targetDate: null, savedPaise: 40_000_000 },
    { ...base, id: "chit", name: "VM chit", kind: "chit", priority: 0, targetPaise: null, targetDate: null },
  ];
  const s = { today, emergencyFundMonths: 6, avgMonthlyExpensePaise: 7_190_000 };

  it("sinking due in 2 months is funded before goals, emergency stops at its target", () => {
    const r = distribute(5_000_000, funds, s);
    expect(r.contributions[0]).toMatchObject({ fundId: "ins", amountPaise: 1_500_000, step: "sinking_due" });
    // emergency target 6 × 71,900 = 4,31,400 → short 31,400
    expect(r.contributions[1]).toMatchObject({ fundId: "em", amountPaise: 3_140_000, step: "emergency" });
    expect(r.contributions[2]).toMatchObject({ fundId: "car", amountPaise: 360_000, step: "goal" });
    expect(r.unallocated).toBe(0);
    expect(r.contributions.reduce((a, c) => a + c.amountPaise, 0)).toBe(5_000_000);
    expect(r.contributions.find((c) => c.fundId === "chit")).toBeUndefined();
  });

  it("monthly_cap is never exceeded, and counts what was already contributed", () => {
    const capped = funds.map((f) => (f.id === "car" ? { ...f, monthlyCapPaise: 1_000_000, contributedThisMonth: 400_000 } : f.id === "house" ? { ...f, monthlyCapPaise: 500_000 } : f));
    const r = distribute(20_000_000, capped, s);
    expect(r.contributions.filter((c) => c.fundId === "car").reduce((a, c) => a + c.amountPaise, 0)).toBe(600_000);
    expect(r.contributions.filter((c) => c.fundId === "house").reduce((a, c) => a + c.amountPaise, 0)).toBe(500_000);
    expect(r.unallocated).toBe(20_000_000 - 1_500_000 - 3_140_000 - 600_000 - 500_000);
  });

  it("remainder goes to the longest-horizon fund", () => {
    const small = funds.map((f) => (f.id === "car" ? { ...f, targetPaise: 100 } : f.id === "house" ? { ...f, targetPaise: 100 } : f));
    const r = distribute(5_000_000, small, s);
    const rem = r.contributions.find((c) => c.step === "remainder");
    expect(rem?.fundId).toBe("house");
    expect(r.unallocated).toBe(0);
  });

  it("describes the preview", () => {
    const r = distribute(1_240_000, [funds[3] as WaterfallFund, funds[0] as WaterfallFund], { ...s, avgMonthlyExpensePaise: 6_750_000 });
    expect(describeDistribution(1_240_000, r, (p) => formatINR(p))).toBe("₹12,400 surplus → Emergency ₹5,000, Car ₹7,400");
  });
});

describe("§5.2 / §5.3 plan + feasibility", () => {
  const funds: PlanFund[] = [
    { id: "car", name: "Car", kind: "goal", status: "active", priority: 1, targetPaise: 32_500_000, targetDate: "2028-03-31", savedPaise: 5_000_000, monthlyCapPaise: null },
    { id: "house", name: "House", kind: "goal", status: "active", priority: 2, targetPaise: 120_000_000, targetDate: "2030-12-01", savedPaise: 0, monthlyCapPaise: null },
    { id: "vm", name: "VM chit", kind: "chit", status: "active", priority: 0, targetPaise: null, targetDate: null, savedPaise: 0, monthlyCapPaise: null, chitMonthlyPaise: 2_420_000 },
  ];
  const caps = [
    { categoryId: "groc", name: "Groceries", kind: "need" as const, capPaise: 1_500_000 },
    { categoryId: "eat", name: "Eating Out", kind: "want" as const, capPaise: 800_000 },
  ];

  it("savings-first derives the allocated amount", () => {
    const r = monthPlan({ today, expectedIncomePaise: 20_000_000, funds, fixedRecurringPaise: 6_480_000, caps, mode: "savings_first" });
    // car 18,334 + house 25,000 + chit 24,200
    expect(r.committedSavings).toBe(1_833_334 + 2_500_000 + 2_420_000);
    expect(r.allocated).toBe(20_000_000 - 6_753_334 - 6_480_000);
  });

  it("infeasible plan → critical alert with three computed fixes", () => {
    const f = feasibility({ today, expectedIncomePaise: 15_000_000, funds, fixedRecurringPaise: 6_480_000, caps, mode: "savings_first" });
    // required = 67,533.34 + 64,800 + 23,000 = 1,55,333.34 → headroom −5,333.34
    expect(f.requiredTotal).toBe(15_533_334);
    expect(f.headroom).toBe(-533_334);
    expect(f.status).toBe("infeasible");
    expect(f.alert).toEqual({ type: "PLAN_INFEASIBLE", severity: "critical" });
    expect(f.fixes.map((x) => x.kind)).toEqual(["push_date", "reduce_target", "cut_category"]);
    const push = f.fixes[0];
    expect(push?.kind === "push_date" && push.fundName).toBe("House");
    if (push?.kind === "push_date") {
      expect(push.covers).toBe(true);
      expect(push.savesPm).toBeGreaterThanOrEqual(533_334);
      expect(push.months).toBe(14); // ceil(1,20,00,000 / (48+14)) = 19,355 ≤ 19,666.66 wanted; 13 gives 19,672
    }
    const red = f.fixes[1];
    if (red?.kind === "reduce_target") {
      expect(red.covers).toBe(true);
      expect(red.savesPm).toBeGreaterThanOrEqual(533_334);
    }
    const cut = f.fixes[2];
    expect(cut).toMatchObject({ kind: "cut_category", name: "Eating Out", cutBy: 533_334, covers: true });
  });

  it("tight plan → warn", () => {
    const f = feasibility({ today, expectedIncomePaise: 16_000_000, funds, fixedRecurringPaise: 6_480_000, caps, mode: "savings_first" });
    expect(f.status).toBe("tight");
    expect(f.alert?.type).toBe("PLAN_TIGHT");
  });
});

describe("§5.6 EMI + big purchase", () => {
  it("₹9,60,000 at 9.2% over 84 months, to the paisa", () => {
    // independent float oracle, only to cross-check the fixed-point implementation
    const r = 0.092 / 12;
    const f = Math.pow(1 + r, 84);
    const oracle = Math.round(((96_000_000 * r * f) / (f - 1)));
    expect(emi(96_000_000, 920, 84)).toBe(oracle);
    expect(emi(96_000_000, 920, 84)).toBe(1_554_313);
  });
  it("zero rate and zero loan", () => {
    expect(emi(1_200_000, 0, 12)).toBe(100_000);
    expect(emi(0, 920, 84)).toBe(0);
  });
  it("car plan from the spec narrative", () => {
    const p = purchasePlan({
      purchasePricePaise: 120_000_000,
      downPaymentBps: 2_000,
      oneTimeCostsPaise: 8_500_000,
      loanRateBps: 920,
      loanTenureMonths: 84,
      expectedIncomePaise: 8_600_000,
      existingEmiPaise: 2_200_000,
      maxEmiToIncomePct: 40,
      savingPerMonthPaise: 1_800_000,
    });
    expect(p.downPayment).toBe(24_000_000);
    expect(p.targetPaise).toBe(32_500_000);
    expect(p.loan).toBe(96_000_000);
    expect(p.emi).toBe(1_554_313);
    expect(p.newEmiCap).toBe(3_754_313);
    expect(p.emiToIncomeBps).toBe(1_807);
    expect(p.monthsToSave).toBe(19);
    expect(p.warnings).toEqual([]);
  });
  it("loan repayment and prepayment", () => {
    expect(monthsToRepay(96_000_000, 920, 1_554_313)).toBe(84);
    expect(prepaymentSavesMonths(96_000_000, 920, 1_554_313, 10_000_000)).toBeGreaterThan(0);
  });
});

describe("§5.7 monthly goals", () => {
  const ctx: GoalContext = {
    month: "2026-11",
    asOf: "2026-11-30",
    expenses: [
      { categoryId: "eat", amountPaise: 150_000, spentOn: "2026-11-03" },
      { categoryId: "petrol", amountPaise: 120_000, spentOn: "2026-11-10" },
      { categoryId: "groc", amountPaise: 300_000, spentOn: "2026-11-10" },
      { categoryId: "groc", amountPaise: 100_000, spentOn: "2026-11-20" },
    ],
    fundContributionsPaise: 2_500_000,
    trailingCategorySpend: new Map([["petrol", [150_000, 150_000, 150_000]]]),
  };
  it("save_amount", () => {
    expect(evaluateGoal({ id: "1", type: "save_amount", targetValue: 2_500_000 }, ctx).met).toBe(true);
    expect(evaluateGoal({ id: "1", type: "save_amount", targetValue: 2_500_001 }, ctx).met).toBe(false);
  });
  it("cap_category", () => {
    expect(evaluateGoal({ id: "2", type: "cap_category", targetValue: 200_000, categoryId: "eat" }, ctx).met).toBe(true);
    expect(evaluateGoal({ id: "2", type: "cap_category", targetValue: 100_000, categoryId: "eat" }, ctx).met).toBe(false);
  });
  it("reduce_vs_avg (15% under ₹1,500 avg = ₹1,275)", () => {
    const p = evaluateGoal({ id: "3", type: "reduce_vs_avg", targetValue: 15, categoryId: "petrol" }, ctx);
    expect(p.target).toBe(127_500);
    expect(p.met).toBe(true);
    expect(evaluateGoal({ id: "3", type: "reduce_vs_avg", targetValue: 25, categoryId: "petrol" }, ctx).met).toBe(false);
  });
  it("no_spend_days (30 days − 3 spend days = 27)", () => {
    const p = evaluateGoal({ id: "4", type: "no_spend_days", targetValue: 27 }, ctx);
    expect(p.value).toBe(27);
    expect(p.met).toBe(true);
    expect(evaluateGoal({ id: "4", type: "no_spend_days", targetValue: 28 }, ctx).met).toBe(false);
  });
  it("log_streak needs every day", () => {
    expect(evaluateGoal({ id: "5", type: "log_streak", targetValue: 0 }, ctx).met).toBe(false);
    const all = new Set(Array.from({ length: 30 }, (_, k) => `2026-11-${String(k + 1).padStart(2, "0")}`));
    expect(evaluateGoal({ id: "5", type: "log_streak", targetValue: 0 }, { ...ctx, loggedDays: all }).met).toBe(true);
  });
  it("off-pace alert only after 70% of the month", () => {
    const early = { ...ctx, asOf: "2026-11-10" };
    const g = { id: "6", type: "cap_category" as const, targetValue: 100_000, categoryId: "groc" };
    expect(shouldAlertOffPace(early, evaluateGoal(g, early))).toBe(false);
    const late = { ...ctx, asOf: "2026-11-22" };
    expect(shouldAlertOffPace(late, evaluateGoal(g, late))).toBe(true);
  });
  it("streaks", () => {
    expect(goalStreak(["met", "missed", "met", "met", "met", "active"])).toBe(3);
    expect(goalStreak(["met", "missed"])).toBe(0);
  });
});

describe("recurring payments into a fund count as committed savings", () => {
  const sip: PlanFund = { id: "mf", name: "Mutual fund", kind: "investment", status: "active", priority: 5, targetPaise: null, targetDate: null, savedPaise: 0, monthlyCapPaise: null };
  const rule = (o: Partial<Parameters<typeof recurringPmByFund>[0][number]> = {}) => ({ fundId: "mf", amountPaise: 100_000, cadence: "monthly" as const, startOn: null, endOn: null, ...o });

  it("sums monthly-equivalents per fund: monthly ×1, weekly ×4, yearly 0, outside start/end 0, expense rules ignored", () => {
    const m = recurringPmByFund(
      [rule(), rule({ amountPaise: 50_000, cadence: "weekly" }), rule({ cadence: "yearly" }), rule({ startOn: "2027-01-01" }), rule({ endOn: "2026-11-30" }), rule({ fundId: null })],
      "2026-12",
    );
    expect(m.get("mf")).toBe(100_000 + 200_000);
    expect(m.size).toBe(1);
  });

  it("an investment with no target sets aside its SIP", () => {
    expect(requiredPm(sip, today)).toBe(0);
    expect(requiredPm({ ...sip, recurringPmPaise: 100_000 }, today)).toBe(100_000);
  });

  it("a met target still sets aside the SIP; paused or done too, since the rule still posts", () => {
    const met = { ...sip, targetPaise: 100_000, targetDate: "2026-12-10", savedPaise: 100_000, recurringPmPaise: 100_000 };
    expect(requiredPm(met, today)).toBe(100_000);
    expect(requiredPm({ ...met, status: "paused" }, today)).toBe(100_000);
    expect(requiredPm({ ...met, status: "done" }, today)).toBe(100_000);
  });

  it("takes the larger of target need and recurring payment — never both", () => {
    const goal: PlanFund = { ...sip, kind: "goal", targetPaise: 1_200_000, targetDate: "2027-12-01", savedPaise: 0 }; // 12 months → 1,00,000/mo
    expect(requiredPm({ ...goal, recurringPmPaise: 40_000 }, today)).toBe(100_000);
    expect(requiredPm({ ...goal, recurringPmPaise: 150_000 }, today)).toBe(150_000);
  });

  it("chits keep their fixed payment; their own rule is not added on top", () => {
    const chit: PlanFund = { ...sip, kind: "chit", chitMonthlyPaise: 2_420_000, recurringPmPaise: 2_420_000 };
    expect(requiredPm(chit, today)).toBe(2_420_000);
  });

  it("monthPlan reserves the SIP before caps", () => {
    const r = monthPlan({ today, expectedIncomePaise: 10_000_000, funds: [{ ...sip, recurringPmPaise: 100_000 }], fixedRecurringPaise: 0, caps: [], mode: "savings_first" });
    expect(r.committedSavings).toBe(100_000);
    expect(r.allocatable).toBe(9_900_000);
  });

  it("feasibility does not offer to push the date of a goal whose need is set by its recurring payment", () => {
    const goal: PlanFund = { ...sip, kind: "goal", targetPaise: 1_200_000, targetDate: "2027-12-01", recurringPmPaise: 150_000 };
    const f = feasibility({ today, expectedIncomePaise: 100_000, funds: [goal], fixedRecurringPaise: 0, caps: [], mode: "savings_first" });
    expect(f.status).toBe("infeasible");
    expect(f.fixes.find((x) => x.kind === "push_date")).toBeUndefined();
  });
});

describe("Plan screen: chits on their fixed schedule", () => {
  it("adds one payment a month from next month until monthly × months is paid, then holds", () => {
    // Lease return fund: ₹50,000 × 6 = ₹3,00,000; ₹1,00,000 in already
    const c = chitPlan({ savedPaise: 10_000_000, monthlyPaise: 5_000_000, monthsTotal: 6, startMonth: null }, "2026-12", 8);
    expect(c.totalPaise).toBe(30_000_000);
    expect(c.balances).toEqual([10_000_000, 15_000_000, 20_000_000, 25_000_000, 30_000_000, 30_000_000, 30_000_000, 30_000_000]);
    expect(c.paidUpMonth).toBe("2027-04");
  });

  it("works out the paid-up month beyond the window", () => {
    // VM Jewellery: ₹25,000 × 20, ₹25,000 in → 19 more payments, Jan 2027 … Jul 2028
    const c = chitPlan({ savedPaise: 2_500_000, monthlyPaise: 2_500_000, monthsTotal: 20, startMonth: null }, "2026-12", 12);
    expect(c.balances.at(-1)).toBe(2_500_000 * 12);
    expect(c.paidUpMonth).toBe("2028-07");
  });

  it("waits for a chit that starts later", () => {
    const c = chitPlan({ savedPaise: 0, monthlyPaise: 100_000, monthsTotal: 2, startMonth: "2027-03" }, "2026-12", 6);
    expect(c.balances).toEqual([0, 0, 0, 100_000, 200_000, 200_000]);
    expect(c.paidUpMonth).toBe("2027-04");
  });

  it("holds the balance flat when terms are not entered", () => {
    const c = chitPlan({ savedPaise: 2_500_000, monthlyPaise: null, monthsTotal: null, startMonth: null }, "2026-12", 3);
    expect(c).toEqual({ balances: [2_500_000, 2_500_000, 2_500_000], totalPaise: null, paidUpMonth: null });
  });

  it("an already paid-up chit is paid up now", () => {
    expect(chitPlan({ savedPaise: 200_000, monthlyPaise: 100_000, monthsTotal: 2, startMonth: null }, "2026-12", 2).paidUpMonth).toBe("2026-12");
  });

  it("project() is untouched: same balances, reach and cash as before", () => {
    const r = project({
      startMonth: "2026-12",
      months: 3,
      incomePaise: 1_000_000,
      commitmentsPaise: 200_000,
      variableSpendPaise: 300_000,
      funds: [{ id: "mf", name: "Mutual fund", savedPaise: 100_000, targetPaise: 400_000, targetMonth: "2027-06", pmPaise: 100_000, requiredPmPaise: 50_000 }],
    });
    expect(r.points.map((p) => p.balances.mf)).toEqual([200_000, 300_000, 400_000]);
    expect(r.reached.mf).toBe("2027-02");
    expect(r.points.map((p) => p.endingCashPaise)).toEqual([400_000, 800_000, 1_200_000]);
  });
});
