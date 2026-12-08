import { describe, expect, it } from "vitest";
import { defaultInputs, projectRetirement } from "./projection";
import { simulateContributions } from "./contributionSimulator";

const inputs = { ...defaultInputs, currentCashSavings: 0, currentInvestments: 0,
  cashSavingsContribution: 0, investmentContribution: 0, includeCpf: false, retirementSpendingAnnual: 42_000 };

describe("monthly plan simulator", () => {
  it("estimates each allocation using the actual drawdown model", () => {
    const cash = simulateContributions(inputs, 0)!;
    const mixed = simulateContributions(inputs, 35)!;
    const invested = simulateContributions(inputs, 100)!;
    expect(invested.monthly).toBeLessThan(mixed.monthly);
    expect(mixed.monthly).toBeLessThan(cash.monthly);
    expect(mixed.cash + mixed.investments).toBeCloseTo(mixed.monthly);
    const project = (monthly: number) => projectRetirement({ ...inputs, annualContributionIncreaseRate: 0,
      cashSavingsContribution: monthly * 0.65, investmentContribution: monthly * 0.35 });
    expect(project(mixed.monthly).summary.totalShortfall).toBe(0);
    expect(project(mixed.monthly - 10).summary.totalShortfall).toBeGreaterThan(0);
    expect(inputs.investmentContribution).toBe(0);
  });
  it("distinguishes no need for contributions from no workable solution", () => {
    expect(simulateContributions({ ...inputs, currentCashSavings: 50_000_000 }, 50)?.monthly).toBe(0);
    expect(simulateContributions({ ...inputs, currentAge: 65 }, 50)).toBeNull();
  });
});
