import { defaultInputs } from "./projection";
import type { RetirementInputs } from "../types";

export function quickPlannerInputs(values: {
  age: number; retirementAge: number; endAge: number; spending: number; cash: number; investments: number;
  payout: number; payoutAge: number;
}): RetirementInputs {
  const { age, retirementAge, endAge, spending, cash, investments, payout, payoutAge } = values;
  return {
    ...defaultInputs,
    currentAge: age, retirementAge, endAge, retirementSpendingAnnual: spending * 12,
    currentCashSavings: cash, currentInvestments: investments,
    cashSavingsContribution: 0, investmentContribution: 0, annualContributionIncreaseRate: 0,
    includeCpf: false, cpfOa: 0, cpfSa: 0, cpfRa: 0, cpfMa: 0, cpfLifeMonthlyOverride: 0,
    customIncomeStreams: payout > 0 && payoutAge <= endAge ? [{
      id: "quick-planner-cpf-life", label: "Entered CPF LIFE payout", startAge: payoutAge,
      endAge, amount: payout, frequency: "monthly", growthMode: "fixed", annualIncreaseRate: 0
    }] : []
  };
}
