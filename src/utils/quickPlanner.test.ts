import { expect, it } from "vitest";
import { quickPlannerInputs } from "./quickPlanner";
import { projectRetirement } from "./projection";
import { simulateContributions } from "./contributionSimulator";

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
