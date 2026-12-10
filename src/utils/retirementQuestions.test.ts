import { describe, expect, it } from "vitest";
import { solveRetirementQuestion } from "./retirementQuestions";
import { quickPlannerInputs } from "./quickPlanner";
import { projectRetirement } from "./projection";
import { projectHousehold } from "./householdProjection";
import { createDefaultHouseholdPlan } from "../household";

const individual = { ...quickPlannerInputs({ age: 60, retirementAge: 64, endAge: 67, spending: 1000,
  cash: 24000, investments: 0, payout: 1000, payoutAge: 65 }), cashSavingsContribution: 500,
  cashInterestRate: 0, retirementSpendingInflationRate: 0 };

describe("retirement questions", () => {
  it("tests ages in order, including the bridge to the entered payout", () => {
    const result = solveRetirementQuestion({ individual }, "age", 0, 0);
    expect(result?.value).toBe(62);
    expect(result?.earlierGap).toBe(63);
    expect(result?.horizon).toBe(67);
    expect(individual.retirementAge).toBe(64);
    expect(solveRetirementQuestion({ individual: { ...individual, currentCashSavings: 0, cashSavingsContribution: 0, customIncomeStreams: [] } }, "age", 0, 0)).toBeNull();
  });

  it("returns tested spending and contribution boundaries rather than optimistic rounded values", () => {
    for (const question of ["spending", "contribution"] as const) {
      const plan = { individual: { ...individual, currentCashSavings: 0, customIncomeStreams: [] } };
      const result = solveRetirementQuestion(plan, question, 0, 0)!;
      if (!("individual" in result.scenario)) throw Error("Expected individual scenario");
      const selected = result.scenario.individual;
      expect(projectRetirement(selected).rows.every(row => row.shortfall <= 0.01)).toBe(true);
      const adjacent = question === "spending"
        ? { ...selected, retirementSpendingAnnual: (result.value + 10) * 12 }
        : { ...selected, cashSavingsContribution: result.value - 10 };
      expect(projectRetirement(adjacent).rows.some(row => row.shortfall > 0.01)).toBe(true);
    }
  });

  it("holds the other partner and household horizon fixed", () => {
    const household = createDefaultHouseholdPlan();
    household.currentCashSavings = 50_000_000;
    const original = household.people[0].inputs.retirementAge;
    const result = solveRetirementQuestion({ household }, "age", 1, 50)!;
    if (!("household" in result.scenario)) throw Error("Expected household scenario");
    expect(result.scenario.household.people[0].inputs.retirementAge).toBe(original);
    expect(result.value).toBe(household.people[1].inputs.currentAge + 1);
    expect(projectHousehold(result.scenario.household).rows.length).toBe(projectHousehold(household).rows.length);
  });
});
