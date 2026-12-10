import type { RoomPlan } from "./spendingRoom";
import type { RetirementInputs } from "../types";
import { projectRetirement } from "./projection";
import { projectHousehold } from "./householdProjection";

export const retirementQuestions = {
  contribution: "How much should I save each month?",
  age: "When could I retire?",
  spending: "How much could I spend in retirement?"
} as const;
export type RetirementQuestion = keyof typeof retirementQuestions;

const monthlyLimit = 100_000;

export function scenarioPerson(plan: RoomPlan, person: 0 | 1) {
  return "individual" in plan ? plan.individual : plan.household.people[person].inputs;
}

function replacePerson(plan: RoomPlan, person: 0 | 1, adjust: (inputs: RetirementInputs) => RetirementInputs): RoomPlan {
  if ("individual" in plan) return { individual: adjust(plan.individual) };
  const people = [...plan.household.people] as typeof plan.household.people;
  people[person] = { ...people[person], inputs: adjust(people[person].inputs) };
  return { household: { ...plan.household, people } };
}

function firstGap(plan: RoomPlan, person: 0 | 1) {
  if ("individual" in plan) return projectRetirement(plan.individual).rows.find(row => !(row.shortfall <= 0.01))?.age;
  return projectHousehold(plan.household).rows.find(row => !(row.shortfall <= 0.01))?.people[person].age;
}

export function solveRetirementQuestion(plan: RoomPlan, question: RetirementQuestion, person: 0 | 1, investmentPercent: number) {
  const inputs = scenarioPerson(plan, person);
  const share = investmentPercent / 100;
  const horizon = "individual" in plan ? inputs.endAge : inputs.currentAge + Math.max(...plan.household.people.map(
    member => member.inputs.endAge - member.inputs.currentAge
  ));
  const withAge = (age: number) => replacePerson(plan, person, current => ({
    ...current, retirementAge: age,
    srsContributionEndAge: current.srsContributionEndAge === current.retirementAge ? age : current.srsContributionEndAge
  }));
  const withContribution = (monthly: number) => replacePerson(plan, person, current => ({
    ...current, cashSavingsContribution: monthly * (1 - share), investmentContribution: monthly * share
  }));
  const withSpending = (monthly: number): RoomPlan => "individual" in plan
    ? { individual: { ...plan.individual, retirementSpendingAnnual: monthly * 12 } }
    : { household: { ...plan.household, retirementSpendingAnnual: monthly * 12 } };

  const success = (value: number, scenario: RoomPlan, earlierGap?: number) => ({
    value, scenario, horizon, earlierGap, atLimit: question === "spending" && value === monthlyLimit
  });
  if (question === "age") {
    let earlierGap: number | undefined;
    for (let age = inputs.currentAge + 1; age < horizon && age <= inputs.endAge; age++) {
      const scenario = withAge(age);
      const gap = firstGap(scenario, person);
      if (gap === undefined) return success(age, scenario, earlierGap);
      earlierGap = gap;
    }
    return null;
  }

  const make = question === "contribution" ? withContribution : withSpending;
  const passes = (units: number) => firstGap(make(units * 10), person) === undefined;
  let low = 0, high = monthlyLimit / 10;
  if (question === "contribution") {
    if (passes(0)) return success(0, make(0));
    if (!passes(high)) return null;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (passes(mid)) high = mid;
      else low = mid + 1;
    }
  } else {
    // Zero spending can suppress drawdowns entirely in the fixed/dynamic policies.
    if (!passes(1)) return passes(0) ? success(0, make(0)) : null;
    low = 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (passes(mid)) low = mid;
      else high = mid - 1;
    }
  }
  return passes(low) ? success(low * 10, make(low * 10)) : null;
}
