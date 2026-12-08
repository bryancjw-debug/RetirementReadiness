import { expect, it } from "vitest";
import { quickPlannerInputs } from "./quickPlanner";
import { projectRetirement } from "./projection";
import { quickPlannerCapital, simulateContributions } from "./contributionSimulator";

const values = { age: 30, retirementAge: 62, endAge: 95, spending: 3500, cash: 0, investments: 0, payoutAge: 65, payout: 1000 };

it("counts entered fixed income exactly once from its start age, without inventing CPF balances", () => {
  const inputs = quickPlannerInputs(values);
  const { rows } = projectRetirement(inputs);
  expect(rows.find(row => row.age === 64)?.customIncomeGenerated).toBe(0);
  expect(rows.find(row => row.age === 65)?.customIncomeGenerated).toBe(12000);
  expect(rows.at(-1)?.customIncomeGenerated).toBe(12000);
  expect(inputs.includeCpf).toBe(false);
  expect(rows.every(row => row.cpfOa + row.cpfSa + row.cpfRa + row.cpfMa === 0)).toBe(true);
  expect(simulateContributions(inputs, 50)!.monthly).toBeLessThan(simulateContributions(quickPlannerInputs({ ...values, payout: 0 }), 50)!.monthly);
});

it("does not add pre-retirement payouts to savings", () => {
  const rows = projectRetirement(quickPlannerInputs({ ...values, retirementAge: 68 })).rows;
  expect(rows.find(row => row.age === 65)?.customIncomeGenerated).toBe(0);
  expect(rows.find(row => row.age === 68)?.customIncomeGenerated).toBe(12000);
});

it("finds a separate opening capital target, including inflation and the final spending year", () => {
  const inputs = { ...quickPlannerInputs({ ...values, age: 60, retirementAge: 62, endAge: 64, spending: 1000, payout: 0 }),
    cashInterestRate: 0, retirementReturnRate: 0, passiveIncomeYieldRate: 0, preRetirementInvestmentReturnRate: 0 };
  const { target, projected, growth } = quickPlannerCapital(inputs, { cash: 1700, investments: 0 }, 0);
  expect(target).toBe(Math.ceil(12000 * (1.025 ** 2 + 1.025 ** 3 + 1.025 ** 4)));
  expect(projected).toBe(40800);
  expect(growth).toEqual([{ age: 60, assets: 0 }, { age: 61, assets: 20400 }, { age: 62, assets: 40800 }]);
});

it("reduces capital with CPF LIFE but still funds the years before it begins", () => {
  const inputs = quickPlannerInputs({ ...values, payout: 20000 });
  const withPayout = quickPlannerCapital(inputs, null, 50).target!;
  expect(withPayout).toBeGreaterThan(0);
  expect(withPayout).toBeLessThan(quickPlannerCapital(quickPlannerInputs({ ...values, payout: 0 }), null, 50).target!);
  expect(quickPlannerCapital({ ...inputs, retirementAge: 65 }, null, 50).target).toBe(0);
});

it("shows only income used for first-year spending and reconciles the funding total", () => {
  const inputs = quickPlannerInputs({ ...values, retirementAge: 65, payout: 1_000 });
  const contribution = simulateContributions(inputs, 50)!;
  const { funding } = quickPlannerCapital(inputs, contribution, 50);
  expect(funding.cpf).toBe(12000);
  expect(funding.dividends).toBeGreaterThan(0);
  expect(funding.cpf + funding.dividends + funding.drawdown + funding.unfunded).toBeCloseTo(funding.spending);
  const surplus = quickPlannerCapital(quickPlannerInputs({ ...values, retirementAge: 65, payout: 20_000 }), null, 50).funding;
  expect(surplus.cpf).toBe(surplus.spending);
  expect(surplus.drawdown).toBe(0);
});
