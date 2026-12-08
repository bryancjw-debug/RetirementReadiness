import type { RetirementInputs } from "../types";
import { projectRetirement } from "./projection";

export function simulateContributions(inputs: RetirementInputs, investmentPercent: number) {
  const share = Math.min(100, Math.max(0, investmentPercent)) / 100;
  const run = (monthly: number) => projectRetirement({
    ...inputs,
    cashSavingsContribution: monthly * (1 - share),
    investmentContribution: monthly * share,
    annualContributionIncreaseRate: 0
  });
  const funded = (monthly: number) => {
    const { rows } = run(monthly);
    return rows.length > 0 && rows.every(row => row.shortfall <= 0);
  };
  if (funded(0)) return { monthly: 0, cash: 0, investments: 0 };
  if (inputs.currentAge >= inputs.retirementAge || !funded(100_000)) return null;
  let low = 1, high = 10_000;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (funded(mid * 10)) high = mid;
    else low = mid + 1;
  }
  const monthly = low * 10;
  return { monthly, cash: monthly * (1 - share), investments: monthly * share };
}
