import type { RetirementInputs } from "../types";
import { projectRetirement } from "./projection";

type Split = { cash: number; investments: number };

export function quickPlannerCapital(inputs: RetirementInputs, contribution: Split | null, fallbackInvestmentPercent: number) {
  const { rows } = projectRetirement({
    ...inputs, cashSavingsContribution: contribution?.cash ?? 0,
    investmentContribution: contribution?.investments ?? 0, annualContributionIncreaseRate: 0
  });
  const growth = rows.filter(row => row.age <= inputs.retirementAge).map(row => ({
    age: row.age, assets: row.openingCashSavings + row.openingInvestments
  }));
  const opening = rows.find(row => row.age === inputs.retirementAge)!;
  const spending = opening.spendingNeed;
  const cpf = Math.min(spending, opening.customIncomeGenerated);
  const dividends = Math.min(Math.max(0, spending - cpf), opening.passiveIncomeGenerated);
  const drawdown = Math.min(Math.max(0, spending - cpf - dividends), opening.cashWithdrawal + opening.investmentWithdrawal);
  const funding = { spending, cpf, dividends, drawdown, unfunded: Math.max(0, spending - cpf - dividends - drawdown) };
  const projected = opening.openingCashSavings + opening.openingInvestments;
  const share = projected > 0 ? opening.openingInvestments / projected : fallbackInvestmentPercent / 100;
  const passes = (capital: number) => projectRetirement({
    ...inputs, currentCashSavings: capital * (1 - share), currentInvestments: capital * share
  }, undefined, { startAtRetirement: true }).rows.every(row => row.shortfall <= 0);
  // Solve independently of the rounded monthly contribution, in $1 increments.
  let low = 0, high = Math.max(1, Math.ceil(projected));
  while (high < 1_000_000_000 && !passes(high)) high = Math.min(1_000_000_000, high * 2);
  if (!passes(high)) return { projected, target: null, growth, funding };
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (passes(mid)) high = mid;
    else low = mid + 1;
  }
  return { projected, target: low, growth, funding };
}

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
