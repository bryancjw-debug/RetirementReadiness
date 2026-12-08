import { scenarioBudget, type SpendingScenario } from "./spendingScenario";
import type {
  CpfLifePlan,
  CpfPrRateType,
  CpfPrYear,
  CpfResidencyStatus,
  CpfWorkStatus,
  CustomIncomeStream,
  OneTimeFinancialEvent,
  RetirementInputs,
  RetirementProjection,
  RetirementSumChoice,
  RetirementSummary,
  RetirementYear
} from "../types";
import { insuranceDefaults, insuranceForYear, normalizeInsurance, additionalInsuranceCashExpense } from "./insurance";
import { retirementTaxForYear, srsContributionForAge, srsWithdrawalForAge } from "./srsPlanning";
import { dependantSpendingForYear } from "./lifestyle";

export const CURRENT_POLICY_YEAR = 2026;
const CPF_ANNUAL_CAP_2026 = 37_740;
const SRS_LOCAL_ANNUAL_CAP = 15_300;
const SRS_FOREIGNER_ANNUAL_CAP = 35_700;

const clampNonNegative = (value: number) => Math.max(0, Number.isFinite(value) ? value : 0);

const percentToRate = (value: number) => (Number.isFinite(value) ? value / 100 : 0);

export const defaultInputs: RetirementInputs = {
  retirementTopUp: { enabled: false, annualAmount: 8_000, startAge: 30, endAge: 64 },
  insuranceEstimate: { ...insuranceDefaults },
  currentAge: 30,
  retirementAge: 65,
  endAge: 100,
  currentCashSavings: 50_000,
  currentInvestments: 100_000,
  cashSavingsContribution: 500,
  investmentContribution: 1_000,
  contributionFrequency: "monthly",
  annualContributionIncreaseRate: 2,
  cashInterestRate: 1,
  preRetirementInvestmentReturnRate: 5,
  retirementReturnRate: 1,
  passiveIncomeYieldRate: 4,
  includeLumpSum: false,
  lumpSumAmount: 0,
  lumpSumAge: 65,
  includeCpf: true,
  cpfWorkStatus: "Not contributing",
  cpfResidency: "Singapore Citizen",
  cpfPrYear: "Third Year Or Later",
  cpfPrRateType: "Full Employer And Employee",
  grossMonthlyIncome: 0,
  incomeGrowthRate: 0,
  selfEmployedNetTradeIncomeAnnual: 0,
  selfEmployedVoluntaryCpfAnnual: 0,
  selfEmployedAnnualMedisaveOverride: 0,
  cpfOa: 0,
  cpfSa: 0,
  cpfMa: 0,
  cpfRa: 0,
  cpfOaHousingMonthly: 0,
  cpfOaHousingEndAge: 65,
  cpfMaMedicalPremiumAnnual: 0,
  cpfOaToRaTransferAt55: 0,
  cpfLifeStartAge: 65,
  cpfRetirementSum: "Full",
  cpfLifePlan: "Standard",
  cpfLifeMonthlyOverride: 0,
  retirementLifestylePreset: "Comfortable",
  retirementSpendingAnnual: 42_000,
  retirementSpendingInflationRate: 2.5,
  includeHealthcareCosts: false,
  healthcareCostAnnualToday: 0,
  healthcareInflationRate: 0,
  retirementIncomeMethod: "passive",
  fixedWithdrawalAnnual: 60_000,
  dynamicWithdrawalRate: 4,
  customIncomeStreams: [],
  includeOneTimeEvents: false,
  oneTimeEvents: [],
  includeSrs: false,
  srsResidency: "Singapore Citizen Or Permanent Resident",
  srsFirstContributionPeriod: "Not Sure",
  srsWithdrawalStrategy: "Tax Aware",
  srsCurrentBalance: 0,
  srsAnnualContribution: 0,
  srsContributionEndAge: 65,
  srsReturnRate: 3.5,
  srsFirstWithdrawalAge: 64
};

export function srsContributionCap(inputs: Pick<RetirementInputs, "srsResidency">) {
  return inputs.srsResidency === "Foreigner" ? SRS_FOREIGNER_ANNUAL_CAP : SRS_LOCAL_ANNUAL_CAP;
}

export function srsPrescribedRetirementAge(inputs: Pick<RetirementInputs, "srsFirstContributionPeriod">) {
  if (inputs.srsFirstContributionPeriod === "Before 1 July 2022") return 62;
  if (inputs.srsFirstContributionPeriod === "1 July 2022 To 30 June 2026") return 63;
  return 64;
}

function residentIncomeTax(chargeableIncome: number) {
  const brackets = [
    { width: 20_000, rate: 0 },
    { width: 10_000, rate: 0.02 },
    { width: 10_000, rate: 0.035 },
    { width: 40_000, rate: 0.07 },
    { width: 40_000, rate: 0.115 },
    { width: 40_000, rate: 0.15 },
    { width: 40_000, rate: 0.18 },
    { width: 40_000, rate: 0.19 },
    { width: 40_000, rate: 0.195 },
    { width: 40_000, rate: 0.20 },
    { width: 180_000, rate: 0.22 },
    { width: 500_000, rate: 0.23 },
    { width: Number.POSITIVE_INFINITY, rate: 0.24 }
  ];
  let remaining = clampNonNegative(chargeableIncome);
  let tax = 0;
  for (const bracket of brackets) {
    const taxableInBracket = Math.min(remaining, bracket.width);
    tax += taxableInBracket * bracket.rate;
    remaining -= taxableInBracket;
    if (remaining <= 0) break;
  }
  return tax;
}

export function estimateSrsWithdrawalTax(
  grossWithdrawal: number,
  residency: RetirementInputs["srsResidency"]
) {
  const taxableAmount = clampNonNegative(grossWithdrawal) * 0.5;
  const estimatedTax = residency === "Foreigner"
    ? taxableAmount * 0.24
    : residentIncomeTax(taxableAmount);
  return { taxableAmount, estimatedTax };
}

export function frsForYear(year: number) {
  const known: Record<number, number> = { 2025: 213_000, 2026: 220_400, 2027: 228_200 };
  if (known[year]) return known[year];
  if (year < 2025) return Math.round((213_000 / 1.035 ** (2025 - year)) / 100) * 100;
  return Math.round((228_200 * 1.035 ** (year - 2027)) / 100) * 100;
}

export function retirementSumsForYear(year: number) {
  const frs = frsForYear(year);
  return { brs: Math.round(frs / 2 / 100) * 100, frs, ers: frs * 2 };
}

export function bhsForYear(year: number) {
  const known: Record<number, number> = {
    2016: 49_800,
    2017: 52_000,
    2018: 54_500,
    2019: 57_200,
    2020: 60_000,
    2021: 63_000,
    2022: 66_000,
    2023: 68_500,
    2024: 71_500,
    2025: 75_500,
    2026: 79_000
  };
  if (known[year]) return known[year];
  if (year < 2016) return 49_800;
  return Math.round((79_000 * 1.046 ** (year - 2026)) / 100) * 100;
}

export function projectionYear(inputs: RetirementInputs, age: number) {
  return CURRENT_POLICY_YEAR + Math.max(0, age - inputs.currentAge);
}

export function applicableBhs(currentAge: number, age = currentAge) {
  // BHS freezes in the year a member turns 65, including existing older cohorts.
  return bhsForYear(CURRENT_POLICY_YEAR + Math.min(age, 65) - currentAge);
}

export function progressedCpfPrYear(startingYear: CpfPrYear, yearsFromStart: number): CpfPrYear {
  if (startingYear === "Third Year Or Later") return startingYear;
  if (startingYear === "Second Year") return yearsFromStart >= 1 ? "Third Year Or Later" : startingYear;
  if (yearsFromStart >= 2) return "Third Year Or Later";
  if (yearsFromStart >= 1) return "Second Year";
  return "First Year";
}

function cpfTargetForChoice(choice: RetirementSumChoice, year: number) {
  const sums = retirementSumsForYear(year);
  if (choice === "Basic") return sums.brs;
  if (choice === "Enhanced") return sums.ers;
  return sums.frs;
}

type CpfContributionRate = { total: number; employee: number };
type CpfAllocation = { oa: number; sa: number; ma: number };
type CpfContribution = {
  oa: number;
  sa: number;
  ma: number;
  ra: number;
  total: number;
  employee: number;
  employer: number;
};

function cpfAgeBand(age: number) {
  if (age <= 55) return "55";
  if (age <= 60) return "60";
  if (age <= 65) return "65";
  if (age <= 70) return "70";
  return "over70";
}

export function cpfAllocationRates(age: number, year = CURRENT_POLICY_YEAR): CpfAllocation {
  if (age <= 35) return { oa: 0.6217, sa: 0.1621, ma: 0.2162 };
  if (age <= 45) return { oa: 0.5677, sa: 0.1891, ma: 0.2432 };
  if (age <= 50) return { oa: 0.5136, sa: 0.2162, ma: 0.2702 };
  if (age <= 55) return { oa: 0.4055, sa: 0.3108, ma: 0.2837 };
  if (year >= 2027 && age <= 60) return { oa: 0.3382, sa: 0.3661, ma: 0.2957 };
  if (year >= 2027 && age <= 65) return { oa: 0.1347, sa: 0.4615, ma: 0.4038 };
  if (age <= 60) return { oa: 0.353, sa: 0.3382, ma: 0.3088 };
  if (age <= 65) return { oa: 0.14, sa: 0.44, ma: 0.42 };
  if (age <= 70) return { oa: 0.0607, sa: 0.303, ma: 0.6363 };
  return { oa: 0.08, sa: 0.08, ma: 0.84 };
}

function cpfContributionRates(
  residency: CpfResidencyStatus,
  prYear: CpfPrYear,
  prRateType: CpfPrRateType,
  age: number,
  year = CURRENT_POLICY_YEAR
): CpfContributionRate {
  const band = cpfAgeBand(age);
  const full: Record<string, CpfContributionRate> = year >= 2027
    ? {
        "55": { total: 0.37, employee: 0.2 },
        "60": { total: 0.355, employee: 0.19 },
        "65": { total: 0.26, employee: 0.13 },
        "70": { total: 0.165, employee: 0.075 },
        over70: { total: 0.125, employee: 0.05 }
      }
    : {
        "55": { total: 0.37, employee: 0.2 },
        "60": { total: 0.34, employee: 0.18 },
        "65": { total: 0.25, employee: 0.125 },
        "70": { total: 0.165, employee: 0.075 },
        over70: { total: 0.125, employee: 0.05 }
      };

  if (residency !== "Permanent Resident" || prYear === "Third Year Or Later" || prRateType === "Full Employer And Employee") {
    return full[band];
  }

  if (prRateType === "Graduated Employer And Employee") {
    if (prYear === "First Year") {
      if (band === "55" || band === "60") return { total: 0.09, employee: 0.05 };
      return { total: 0.085, employee: 0.05 };
    }
    if (band === "55") return { total: 0.24, employee: 0.15 };
    if (band === "60") return { total: 0.185, employee: 0.125 };
    if (band === "65") return { total: 0.11, employee: 0.075 };
    return { total: 0.085, employee: 0.05 };
  }

  if (prYear === "First Year") {
    if (band === "55") return { total: 0.22, employee: 0.05 };
    if (band === "60") return { total: year >= 2027 ? 0.215 : 0.21, employee: 0.05 };
    if (band === "65") return { total: year >= 2027 ? 0.18 : 0.175, employee: 0.05 };
    if (band === "70") return { total: 0.14, employee: 0.05 };
    return { total: 0.125, employee: 0.05 };
  }

  if (band === "55") return { total: 0.32, employee: 0.15 };
  if (band === "60") return { total: year >= 2027 ? 0.29 : 0.285, employee: 0.125 };
  if (band === "65") return { total: year >= 2027 ? 0.205 : 0.2, employee: 0.075 };
  if (band === "70") return { total: 0.14, employee: 0.05 };
  return { total: 0.125, employee: 0.05 };
}

function monthlyCpfAmount(monthlyWage: number, rate: CpfContributionRate) {
  if (monthlyWage <= 50) return { total: 0, employee: 0 };
  const employerRate = Math.max(0, rate.total - rate.employee);
  if (monthlyWage <= 500) return { total: monthlyWage * employerRate, employee: 0 };
  if (monthlyWage <= 750) {
    const employee = rate.employee * 3 * (monthlyWage - 500);
    return { total: monthlyWage * employerRate + employee, employee };
  }
  return { total: monthlyWage * rate.total, employee: monthlyWage * rate.employee };
}

export function selfEmployedMandatoryMedisave(age: number, netTradeIncome: number) {
  const nti = clampNonNegative(netTradeIncome);
  if (nti <= 6_000) return 0;

  const band = age < 35
    ? { lowRate: 0.04, phaseRate: 0.16, maxRate: 0.08, maximum: 7_680 }
    : age < 45
      ? { lowRate: 0.045, phaseRate: 0.18, maxRate: 0.09, maximum: 8_640 }
      : age < 50
        ? { lowRate: 0.05, phaseRate: 0.20, maxRate: 0.10, maximum: 9_600 }
        : { lowRate: 0.0525, phaseRate: 0.21, maxRate: 0.105, maximum: 10_080 };

  if (nti <= 12_000) return nti * band.lowRate;
  if (nti <= 18_000) return 12_000 * band.lowRate + (nti - 12_000) * band.phaseRate;
  return Math.min(nti * band.maxRate, band.maximum);
}

export function activeIncomeAnnual(inputs: RetirementInputs, age: number) {
  if (!inputs.includeCpf || inputs.cpfWorkStatus === "Not contributing" || age >= inputs.retirementAge) return 0;
  const yearsFromStart = Math.max(0, age - inputs.currentAge);
  const startingAnnualIncome = inputs.cpfWorkStatus === "Self-employed"
    ? clampNonNegative(inputs.selfEmployedNetTradeIncomeAnnual) || clampNonNegative(inputs.grossMonthlyIncome) * 12
    : clampNonNegative(inputs.grossMonthlyIncome) * 12;
  return startingAnnualIncome * Math.pow(1 + percentToRate(inputs.incomeGrowthRate), yearsFromStart);
}

export function cpfContributionForYear(inputs: RetirementInputs, age: number): CpfContribution {
  const annualIncome = activeIncomeAnnual(inputs, age);
  if (!inputs.includeCpf || inputs.cpfWorkStatus === "Not contributing" || age >= inputs.retirementAge) return { oa: 0, sa: 0, ma: 0, ra: 0, total: 0, employee: 0, employer: 0 };

  if (inputs.cpfWorkStatus === "Self-employed") {
    const yearsFromStart = Math.max(0, age - inputs.currentAge);
    const startingNti = clampNonNegative(inputs.selfEmployedNetTradeIncomeAnnual);
    const declaredNti = startingNti > 0
      ? startingNti * Math.pow(1 + percentToRate(inputs.incomeGrowthRate), yearsFromStart)
      : annualIncome;
    const mandatoryMa = Math.min(
      clampNonNegative(inputs.selfEmployedAnnualMedisaveOverride)
        || selfEmployedMandatoryMedisave(age, declaredNti),
      CPF_ANNUAL_CAP_2026
    );
    const voluntaryTotal = Math.min(
      clampNonNegative(inputs.selfEmployedVoluntaryCpfAnnual),
      Math.max(0, CPF_ANNUAL_CAP_2026 - mandatoryMa)
    );
    const allocation = cpfAllocationRates(age, projectionYear(inputs, age));
    const voluntaryMa = voluntaryTotal * allocation.ma;
    const voluntaryRetirement = voluntaryTotal * allocation.sa;
    const voluntaryOa = Math.max(0, voluntaryTotal - voluntaryMa - voluntaryRetirement);
    return age >= 55
      ? {
          oa: voluntaryOa,
          sa: 0,
          ma: mandatoryMa + voluntaryMa,
          ra: voluntaryRetirement,
          total: mandatoryMa + voluntaryTotal,
          employee: mandatoryMa + voluntaryTotal,
          employer: 0
        }
      : {
          oa: voluntaryOa,
          sa: voluntaryRetirement,
          ma: mandatoryMa + voluntaryMa,
          ra: 0,
          total: mandatoryMa + voluntaryTotal,
          employee: mandatoryMa + voluntaryTotal,
          employer: 0
        };
  }

  if (!annualIncome) return { oa: 0, sa: 0, ma: 0, ra: 0, total: 0, employee: 0, employer: 0 };
  const year = projectionYear(inputs, age);
  const prYear = inputs.cpfResidency === "Permanent Resident"
    ? progressedCpfPrYear(inputs.cpfPrYear, Math.max(0, age - inputs.currentAge))
    : inputs.cpfPrYear;
  const rate = cpfContributionRates(inputs.cpfResidency, prYear, inputs.cpfPrRateType, age, year);
  const allocation = cpfAllocationRates(age, year);
  const cpfWage = Math.min(8000, Math.max(0, annualIncome / 12)) * 12;
  const monthly = monthlyCpfAmount(cpfWage / 12, rate);
  const total = Math.min(monthly.total * 12, CPF_ANNUAL_CAP_2026);
  const employee = Math.min(monthly.employee * 12, total);
  const ma = total * allocation.ma;
  const retirementAllocation = total * allocation.sa;
  const oa = Math.max(0, total - ma - retirementAllocation);
  return age >= 55
    ? { oa, sa: 0, ma, ra: retirementAllocation, total, employee, employer: Math.max(0, total - employee) }
    : { oa, sa: retirementAllocation, ma, ra: 0, total, employee, employer: Math.max(0, total - employee) };
}

function interpolatePoints(value: number, points: number[][]) {
  if (value <= 0) return 0;
  if (value <= points[0][0]) return (value / points[0][0]) * points[0][1];
  for (let index = 1; index < points.length; index += 1) {
    if (value <= points[index][0]) {
      const a = points[index - 1];
      const b = points[index];
      const t = (value - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return points.at(-1)![1];
}

function cpfLifeMonthlyFromRaBase(ra: number, startAge: number) {
  // CPF Board's 2026 reference examples are expressed as RA savings at age 55.
  // Convert those reference balances to the selected payout age at 4% p.a.,
  // then interpolate between the published age-65 and age-70 monthly payouts.
  const age = Math.min(70, Math.max(65, startAge));
  const payoutAgeFactor = (age - 65) / 5;
  const references = [
    [50_000, 490, 670],
    [110_200, 950, 1_280],
    [150_000, 1_250, 1_670],
    [220_400, 1_780, 2_380],
    [300_000, 2_380, 3_170],
    [440_800, 3_440, 4_580]
  ];
  const points = references.map(([at55, payout65, payout70]) => {
    let projectedRa = at55;
    for (let projectionAge = 55; projectionAge < age; projectionAge += 1) {
      projectedRa += projectedRa * 0.04
        + Math.min(30_000, projectedRa) * 0.02
        + Math.min(30_000, Math.max(0, projectedRa - 30_000)) * 0.01;
    }
    return [projectedRa, payout65 + (payout70 - payout65) * payoutAgeFactor];
  });
  if (ra <= 0) return 0;
  return interpolatePoints(ra, points);
}

export function cpfLifeAnnual(
  inputs: RetirementInputs,
  base: number,
  startAge: number,
  age: number
) {
  let monthly = inputs.cpfLifeMonthlyOverride > 0
    ? inputs.cpfLifeMonthlyOverride
    : cpfLifeMonthlyFromRaBase(base, startAge);

  if (inputs.cpfLifeMonthlyOverride <= 0 && inputs.cpfLifePlan === "Basic") {
    monthly *= 0.86;
  }

  if (inputs.cpfLifePlan === "Escalating") {
    monthly *= (inputs.cpfLifeMonthlyOverride > 0 ? 1 : 0.78) * 1.02 ** Math.max(0, age - startAge);
  }

  return monthly * 12;
}

export function cpfInterest(cpf: CpfState, age: number, lifeStarted: boolean, plan: CpfLifePlan) {
  let oa = cpf.oa * 0.025;
  let sa = cpf.sa * 0.04;
  let ma = cpf.ma * 0.04;
  let ra = lifeStarted && plan !== "Basic" ? 0 : cpf.ra * 0.04;
  const total = cpf.oa + cpf.sa + cpf.ma + cpf.ra;

  if (total > 0) {
    if (age < 55) {
      sa += Math.min(60_000, total) * 0.01;
    } else if (!lifeStarted || plan === "Basic") {
      ra += Math.min(30_000, total) * 0.02 + Math.min(30_000, Math.max(0, total - 30_000)) * 0.01;
    }
  }

  return { oa, sa, ma, ra };
}

export type CpfState = {
  saLocked?: number;
  raTopupBasis?: number;
  oa: number;
  sa: number;
  ma: number;
  ra: number;
  lifeReserve: number;
  lifeBase: number;
  raFormed: boolean;
  lifeStarted: boolean;
};

export function createInitialCpfState(inputs: RetirementInputs): CpfState {
  if (!inputs.includeCpf) {
    return { oa: 0, sa: 0, ma: 0, ra: 0, lifeReserve: 0, lifeBase: 0, raFormed: false, lifeStarted: false };
  }

  let oa = clampNonNegative(inputs.cpfOa);
  let sa = clampNonNegative(inputs.cpfSa);
  let ra = clampNonNegative(inputs.cpfRa);
  const raFormed = inputs.currentAge >= 55;

  if (raFormed && sa > 0) {
    // Compatibility for an older saved profile: SA is closed from age 55.
    // Move legacy SA to RA up to the current FRS, then to OA.
    const roomInRa = Math.max(0, retirementSumsForYear(CURRENT_POLICY_YEAR).frs - ra);
    const toRa = Math.min(sa, roomInRa);
    ra += toRa;
    sa -= toRa;
    oa += sa;
    sa = 0;
  }

  return {
    oa,
    sa,
    ma: clampNonNegative(inputs.cpfMa),
    ra,
    saLocked: 0,
    raTopupBasis: ra,
    lifeReserve: 0,
    lifeBase: 0,
    raFormed,
    lifeStarted: false
  };
}

function sanitizeCustomIncomeStreams(inputs: RetirementInputs, currentAge: number, endAge: number): CustomIncomeStream[] {
  return (inputs.customIncomeStreams ?? []).map((stream, index) => {
    const startAge = Math.min(
      Math.max(currentAge, Math.floor(clampNonNegative(stream.startAge))),
      endAge
    );
    const endAgeForStream = Math.min(
      Math.max(startAge, Math.floor(clampNonNegative(stream.endAge))),
      endAge
    );

    return {
      id: stream.id || `custom-income-${index + 1}`,
      label: stream.label?.trim() || `Income Stream ${index + 1}`,
      startAge,
      endAge: endAgeForStream,
      amount: clampNonNegative(stream.amount),
      frequency: stream.frequency === "yearly" ? "yearly" : "monthly",
      growthMode: stream.growthMode === "increasing" ? "increasing" : "fixed",
      annualIncreaseRate: Number.isFinite(stream.annualIncreaseRate) ? stream.annualIncreaseRate : 0
    };
  });
}

function sanitizeOneTimeEvents(inputs: RetirementInputs, currentAge: number, endAge: number): OneTimeFinancialEvent[] {
  return (inputs.oneTimeEvents ?? []).map((event, index) => ({
    id: event.id || `one-time-${index + 1}`,
    label: event.label?.trim() || `Financial Event ${index + 1}`,
    age: Math.min(endAge, Math.max(currentAge, Math.floor(clampNonNegative(event.age)))),
    amount: clampNonNegative(event.amount),
    direction: event.direction === "outflow" ? "outflow" : "inflow",
    certainty: event.certainty === "possible" ? "possible" : "expected"
  }));
}

export function sanitizeInputs(inputs: RetirementInputs): RetirementInputs {
  const currentAge = Math.max(18, Math.floor(clampNonNegative(inputs.currentAge)));
  const retirementAge = Math.max(currentAge + 1, Math.floor(clampNonNegative(inputs.retirementAge)));
  const endAge = Math.max(retirementAge, Math.floor(clampNonNegative(inputs.endAge)));
  const lumpSumAge = Math.min(Math.max(currentAge, Math.floor(clampNonNegative(inputs.lumpSumAge))), endAge);
  const cpfLifeStartAge = Math.min(
    Math.max(65, Math.floor(clampNonNegative(inputs.cpfLifeStartAge))),
    70
  );

  return {
    ...inputs,
    retirementTopUp: {
      enabled: Boolean(inputs.retirementTopUp?.enabled),
      annualAmount: clampNonNegative(inputs.retirementTopUp?.annualAmount ?? 8_000),
      startAge: Math.max(currentAge, Math.floor(clampNonNegative(inputs.retirementTopUp?.startAge ?? currentAge))),
      endAge: Math.min(endAge, Math.floor(clampNonNegative(inputs.retirementTopUp?.endAge ?? retirementAge - 1)))
    },
    insuranceEstimate: normalizeInsurance(inputs.insuranceEstimate),
    currentAge,
    retirementAge,
    endAge,
    lumpSumAge,
    cpfLifeStartAge,
    currentCashSavings: clampNonNegative(inputs.currentCashSavings),
    currentInvestments: clampNonNegative(inputs.currentInvestments),
    cashSavingsContribution: clampNonNegative(inputs.cashSavingsContribution),
    investmentContribution: clampNonNegative(inputs.investmentContribution),
    contributionFrequency: "monthly",
    annualContributionIncreaseRate: Number.isFinite(inputs.annualContributionIncreaseRate)
      ? inputs.annualContributionIncreaseRate
      : 0,
    cashInterestRate: Number.isFinite(inputs.cashInterestRate) ? inputs.cashInterestRate : 0,
    preRetirementInvestmentReturnRate: Number.isFinite(inputs.preRetirementInvestmentReturnRate)
      ? inputs.preRetirementInvestmentReturnRate
      : 0,
    retirementReturnRate: Number.isFinite(inputs.retirementReturnRate) ? inputs.retirementReturnRate : 0,
    passiveIncomeYieldRate: Number.isFinite(inputs.passiveIncomeYieldRate) ? inputs.passiveIncomeYieldRate : 0,
    lumpSumAmount: clampNonNegative(inputs.lumpSumAmount),
    cpfWorkStatus: inputs.cpfWorkStatus ?? "Not contributing",
    cpfResidency: inputs.cpfResidency ?? "Singapore Citizen",
    cpfPrYear: inputs.cpfPrYear ?? "Third Year Or Later",
    cpfPrRateType: inputs.cpfPrRateType ?? "Full Employer And Employee",
    grossMonthlyIncome: clampNonNegative(inputs.grossMonthlyIncome),
    incomeGrowthRate: Number.isFinite(inputs.incomeGrowthRate) ? inputs.incomeGrowthRate : 0,
    selfEmployedNetTradeIncomeAnnual: clampNonNegative(inputs.selfEmployedNetTradeIncomeAnnual),
    selfEmployedVoluntaryCpfAnnual: clampNonNegative(inputs.selfEmployedVoluntaryCpfAnnual),
    selfEmployedAnnualMedisaveOverride: clampNonNegative(inputs.selfEmployedAnnualMedisaveOverride),
    cpfOa: clampNonNegative(inputs.cpfOa),
    cpfSa: clampNonNegative(inputs.cpfSa),
    cpfMa: clampNonNegative(inputs.cpfMa),
    cpfRa: clampNonNegative(inputs.cpfRa),
    cpfOaHousingMonthly: clampNonNegative(inputs.cpfOaHousingMonthly),
    cpfOaHousingEndAge: Math.min(endAge, Math.max(currentAge, Math.floor(clampNonNegative(inputs.cpfOaHousingEndAge ?? inputs.retirementAge)))),
    cpfMaMedicalPremiumAnnual: clampNonNegative(inputs.cpfMaMedicalPremiumAnnual),
    cpfOaToRaTransferAt55: clampNonNegative(inputs.cpfOaToRaTransferAt55),
    cpfLifeMonthlyOverride: clampNonNegative(inputs.cpfLifeMonthlyOverride),
    retirementLifestylePreset: (inputs.retirementLifestylePreset as string) === "Flexible"
      ? "Luxurious"
      : inputs.retirementLifestylePreset ?? "Custom",
    retirementSpendingAnnual: clampNonNegative(inputs.retirementSpendingAnnual),
    retirementSpendingInflationRate: Number.isFinite(inputs.retirementSpendingInflationRate)
      ? inputs.retirementSpendingInflationRate
      : 0,
    // Healthcare is already represented inside the lifestyle presets. Keep the
    // legacy fields for saved-profile compatibility, but do not add them again.
    includeHealthcareCosts: false,
    healthcareCostAnnualToday: 0,
    healthcareInflationRate: 0,
    fixedWithdrawalAnnual: clampNonNegative(inputs.fixedWithdrawalAnnual),
    dynamicWithdrawalRate: clampNonNegative(inputs.dynamicWithdrawalRate),
    customIncomeStreams: sanitizeCustomIncomeStreams(inputs, currentAge, endAge),
    includeOneTimeEvents: Boolean(inputs.includeOneTimeEvents),
    oneTimeEvents: sanitizeOneTimeEvents(inputs, currentAge, endAge),
    includeSrs: Boolean(inputs.includeSrs),
    srsResidency: inputs.srsResidency ?? "Singapore Citizen Or Permanent Resident",
    srsFirstContributionPeriod: inputs.srsFirstContributionPeriod ?? "Not Sure",
    srsWithdrawalStrategy: inputs.srsWithdrawalStrategy ?? "Tax Aware",
    srsCurrentBalance: Math.min(500_000, clampNonNegative(inputs.srsCurrentBalance)),
    srsAnnualContribution: Math.min(clampNonNegative(inputs.srsAnnualContribution), srsContributionCap(inputs)),
    srsContributionEndAge: Math.min(endAge, Math.max(currentAge, Math.floor(
      Number.isFinite(inputs.srsContributionEndAge) ? inputs.srsContributionEndAge : retirementAge
    ))),
    srsContributionStartAge: Math.max(currentAge, Math.floor(clampNonNegative(inputs.srsContributionStartAge ?? currentAge))),
    otherTaxableIncome: inputs.otherTaxableIncome ? {
      annualAmount: clampNonNegative(inputs.otherTaxableIncome.annualAmount),
      startAge: Math.max(retirementAge, Math.floor(clampNonNegative(inputs.otherTaxableIncome.startAge))),
      endAge: Math.max(retirementAge, Math.floor(clampNonNegative(inputs.otherTaxableIncome.endAge))),
      growthRate: Number.isFinite(inputs.otherTaxableIncome.growthRate) ? Math.max(-99, Math.min(100, inputs.otherTaxableIncome.growthRate)) : 0
    } : undefined,
    srsReturnRate: Number.isFinite(inputs.srsReturnRate) ? Math.max(0, Math.min(25, inputs.srsReturnRate)) : defaultInputs.srsReturnRate,
    srsFirstWithdrawalAge: Math.min(
      Math.max(80, currentAge),
      Math.max(currentAge, srsPrescribedRetirementAge(inputs), Math.floor(clampNonNegative(inputs.srsFirstWithdrawalAge)))
    )
  };
}

function calculateAnnualContribution(inputs: RetirementInputs, age: number, amount: number): number {
  if (age >= inputs.retirementAge) return 0;
  const annualBase = amount * 12;
  const yearsFromStart = age - inputs.currentAge;
  return annualBase * Math.pow(1 + percentToRate(inputs.annualContributionIncreaseRate), yearsFromStart);
}

function calculateSpendingNeed(inputs: RetirementInputs, age: number): number {
  if (age < inputs.retirementAge) return 0;
  const yearsFromStart = age - inputs.currentAge;
  return inputs.retirementSpendingAnnual * Math.pow(1 + percentToRate(inputs.retirementSpendingInflationRate), yearsFromStart);
}

function calculateHealthcareCost(inputs: RetirementInputs, age: number): number {
  // Healthcare allowance is built into each lifestyle preset. This function
  // remains as a compatibility seam for older saved profiles.
  void inputs;
  void age;
  return 0;
}

function calculateCustomIncome(inputs: RetirementInputs, age: number): number {
  return inputs.customIncomeStreams.reduce((sum, stream) => {
    if (age < stream.startAge || age > stream.endAge || stream.amount <= 0) return sum;
    const annualBase = stream.frequency === "monthly" ? stream.amount * 12 : stream.amount;
    const yearsFromStart = age - stream.startAge;
    const growthMultiplier = stream.growthMode === "increasing"
      ? Math.pow(1 + percentToRate(stream.annualIncreaseRate), yearsFromStart)
      : 1;
    return sum + annualBase * growthMultiplier;
  }, 0);
}

function oneTimeEventTotals(inputs: RetirementInputs, age: number) {
  if (!inputs.includeOneTimeEvents) return { inflow: 0, outflow: 0 };
  return inputs.oneTimeEvents.reduce((totals, event) => {
    if (event.age !== age || event.amount <= 0) return totals;
    totals[event.direction] += event.amount;
    return totals;
  }, { inflow: 0, outflow: 0 });
}

function calculateWithdrawal(
  inputs: RetirementInputs,
  openingBalance: number,
  income: number,
  spendingNeed: number,
  age: number
): number {
  if (spendingNeed <= 0) return 0;

  if (inputs.retirementIncomeMethod === "fixed") {
    const yearsFromStart = age - inputs.currentAge;
    return inputs.fixedWithdrawalAnnual * Math.pow(1 + percentToRate(inputs.retirementSpendingInflationRate), yearsFromStart);
  }

  if (inputs.retirementIncomeMethod === "dynamic") {
    return openingBalance * percentToRate(inputs.dynamicWithdrawalRate);
  }

  return Math.max(spendingNeed - income, 0);
}

function presentValueOfRetirementShortfalls(inputs: RetirementInputs, rows: RetirementYear[]) {
  const shortfallRows = rows.filter((row) => row.phase === "retirement" && row.shortfall > 0);
  if (!shortfallRows.length) return 0;

  const retirementRate = percentToRate(inputs.retirementReturnRate);
  return shortfallRows.reduce((sum, row) => {
    const yearsAfterRetirement = Math.max(0, row.age - inputs.retirementAge);
    return sum + row.shortfall / Math.pow(1 + retirementRate, yearsAfterRetirement);
  }, 0);
}

function additionalMonthlyRequiredAtRate(
  inputs: RetirementInputs,
  rows: RetirementYear[],
  annualAccumulationRate: number
) {
  const shortfallRows = rows.filter((row) => row.phase === "retirement" && row.shortfall > 0);
  if (!shortfallRows.length) return 0;

  const pvAtRetirement = presentValueOfRetirementShortfalls(inputs, rows);
  const monthlyRate = percentToRate(annualAccumulationRate) / 12;

  const monthsUntilRetirement = Math.max(0, (inputs.retirementAge - inputs.currentAge) * 12);
  if (monthsUntilRetirement <= 0) {
    const remainingMonths = Math.max(1, (inputs.endAge - inputs.currentAge + 1) * 12);
    return rows.reduce((sum, row) => sum + row.shortfall, 0) / remainingMonths;
  }

  if (monthlyRate === 0) return pvAtRetirement / monthsUntilRetirement;
  const accumulationFactor = Math.pow(1 + monthlyRate, monthsUntilRetirement) - 1;
  return (pvAtRetirement * monthlyRate) / accumulationFactor;
}

function additionalMonthlyRequired(inputs: RetirementInputs, rows: RetirementYear[]) {
  return additionalMonthlyRequiredAtRate(inputs, rows, inputs.preRetirementInvestmentReturnRate);
}

function monthlySpendingReductionRequired(inputs: RetirementInputs, rows: RetirementYear[]) {
  const totalShortfall = rows.reduce((sum, row) => sum + row.shortfall, 0);
  if (totalShortfall <= 0) return 0;

  const inflationRate = percentToRate(inputs.retirementSpendingInflationRate);
  const spendingFactor = rows.reduce((sum, row) => {
    if (row.phase !== "retirement" || row.spendingNeed <= 0) return sum;
    const yearsFromStart = Math.max(0, row.age - inputs.currentAge);
    return sum + 12 * Math.pow(1 + inflationRate, yearsFromStart);
  }, 0);

  return spendingFactor > 0 ? totalShortfall / spendingFactor : 0;
}

export function formRaIfNeeded(inputs: RetirementInputs, cpf: CpfState, age: number) {
  if (!inputs.includeCpf || cpf.raFormed || age < 55) return 0;

  const year = projectionYear(inputs, age);
  // RSTU top-ups and their attributed interest never become withdrawable OA.
  const locked = Math.min(cpf.sa, cpf.saLocked ?? 0);
  cpf.sa -= locked;
  cpf.ra += locked;
  cpf.saLocked = 0;
  const target = cpfTargetForChoice(inputs.cpfRetirementSum, year);
  let needed = Math.max(target - cpf.ra, 0);
  const fromSa = Math.min(cpf.sa, needed);
  cpf.sa -= fromSa;
  cpf.ra += fromSa;
  needed -= fromSa;

  const fromOa = Math.min(cpf.oa, needed);
  cpf.oa -= fromOa;
  cpf.ra += fromOa;

  // CPF has closed SA for members aged 55 and above; remaining SA is treated as OA-like liquid CPF savings here.
  cpf.oa += cpf.sa;
  cpf.sa = 0;

  const ers = retirementSumsForYear(year).ers;
  const optionalOaTransfer = Math.min(
    cpf.oa,
    inputs.cpfOaToRaTransferAt55,
    Math.max(0, ers - cpf.ra)
  );
  cpf.oa -= optionalOaTransfer;
  cpf.ra += optionalOaTransfer;
  cpf.raTopupBasis = cpf.ra;
  cpf.raFormed = true;

  return fromSa + fromOa + optionalOaTransfer;
}

export function startCpfLifeIfNeeded(inputs: RetirementInputs, cpf: CpfState, age: number) {
  if (!inputs.includeCpf || cpf.lifeStarted || age < inputs.cpfLifeStartAge) return;
  cpf.lifeStarted = true;
  cpf.lifeBase = Math.max(cpf.ra, 0);
  cpf.lifeReserve = cpf.lifeBase;
  if (inputs.cpfLifePlan === "Basic") {
    cpf.ra *= 0.85;
    cpf.lifeReserve = cpf.ra;
  } else {
    cpf.ra = 0;
  }
}

export function routeRetirementAllocation(inputs: RetirementInputs, cpf: CpfState, age: number, amount: number) {
  const value = clampNonNegative(amount);
  if (!value) return { toRa: 0, toOa: 0, toSa: 0 };

  if (age < 55) {
    cpf.sa += value;
    return { toRa: 0, toOa: 0, toSa: value };
  }

  const target = retirementSumsForYear(projectionYear(inputs, 55)).frs;
  const toRa = Math.min(value, Math.max(0, target - (cpf.raTopupBasis ?? cpf.ra)));
  const toOa = value - toRa;
  if (cpf.lifeStarted) {
    cpf.lifeBase += toRa;
    if (inputs.cpfLifePlan === "Basic") cpf.ra += toRa * 0.85;
    else cpf.lifeReserve += toRa;
  } else cpf.ra += toRa;
  cpf.raTopupBasis = (cpf.raTopupBasis ?? 0) + toRa;
  cpf.oa += toOa;
  return { toRa, toOa, toSa: 0 };
}

export function applyMedisaveCap(inputs: RetirementInputs, cpf: CpfState, age: number) {
  const cap = applicableBhs(inputs.currentAge, age);
  if (cpf.ma <= cap) return 0;
  const overflow = cpf.ma - cap;
  cpf.ma = cap;
  if (age < 55) {
    const frs = retirementSumsForYear(projectionYear(inputs, age)).frs;
    const toSa = Math.min(overflow, Math.max(0, frs - cpf.sa));
    cpf.sa += toSa;
    cpf.oa += overflow - toSa;
  } else {
    routeRetirementAllocation(inputs, cpf, age, overflow);
  }
  return overflow;
}

export function retirementTopUpForYear(inputs: RetirementInputs, cpf: CpfState, age: number, cashAvailable: number) {
  const plan = inputs.retirementTopUp;
  if (!inputs.includeCpf || !plan?.enabled || age < plan.startAge || age > plan.endAge) return { applied: 0, unfilled: 0 };
  const sums = retirementSumsForYear(projectionYear(inputs, age));
  const room = Math.max(0, age < 55 ? sums.frs - cpf.sa : sums.ers - (cpf.raTopupBasis ?? cpf.ra));
  const applied = Math.min(plan.annualAmount, room, Math.max(0, cashAvailable));
  if (age < 55) {
    cpf.sa += applied;
    cpf.saLocked = (cpf.saLocked ?? 0) + applied;
  } else {
    cpf.raTopupBasis = (cpf.raTopupBasis ?? cpf.ra) + applied;
    if (cpf.lifeStarted) {
      // Annual approximation: new retirement inflows buy additional LIFE income.
      cpf.lifeBase += applied;
      if (inputs.cpfLifePlan === "Basic") cpf.ra += applied * 0.85;
      else cpf.lifeReserve += applied;
    } else cpf.ra += applied;
  }
  return { applied, unfilled: Math.max(0, plan.annualAmount - applied) };
}

export function accrueLockedSaInterest(cpf: CpfState, saInterest: number) {
  if (cpf.sa > 0 && (cpf.saLocked ?? 0) > 0) {
    cpf.saLocked = Math.min(cpf.sa + saInterest, (cpf.saLocked ?? 0) * (1 + saInterest / cpf.sa));
  }
}

export function projectRetirement(rawInputs: RetirementInputs, scenario?: SpendingScenario, options?: { startAtRetirement?: boolean }): RetirementProjection {
  const inputs = sanitizeInputs(rawInputs);
  const rows: RetirementYear[] = [];
  let cashBalance = inputs.currentCashSavings;
  let investmentBalance = inputs.currentInvestments;
  let srsBalance = inputs.includeSrs ? inputs.srsCurrentBalance : 0;
  let srsWithdrawalBase = 0;
  const cpf = createInitialCpfState(inputs);

  // A retirement-only run treats supplied balances as opening balances but keeps today's inflation basis.
  for (let age = options?.startAtRetirement ? inputs.retirementAge : inputs.currentAge; age <= inputs.endAge; age += 1) {
    const phase: RetirementYear["phase"] = age < inputs.retirementAge ? "build-up" : "retirement";
    formRaIfNeeded(inputs, cpf, age);
    startCpfLifeIfNeeded(inputs, cpf, age);
    const activeIncome = activeIncomeAnnual(inputs, age);
    const eventTotals = oneTimeEventTotals(inputs, age);
    const srsContribution = srsContributionForAge(inputs, age);
    const srsOpeningBalance = srsBalance;
    srsBalance += srsContribution;
    const srsGrowth = srsBalance * percentToRate(inputs.srsReturnRate);
    srsBalance += srsGrowth;
    let srsWithdrawal = 0;
    if (inputs.includeSrs && age >= inputs.srsFirstWithdrawalAge && age < inputs.srsFirstWithdrawalAge + 10) {
      if (srsWithdrawalBase <= 0) srsWithdrawalBase = srsBalance;
      srsWithdrawal = srsWithdrawalForAge(inputs, age, srsBalance, srsWithdrawalBase);
      srsBalance -= srsWithdrawal;
    }
    const tax = retirementTaxForYear(inputs, age, srsWithdrawal);
    const srsTaxableAmount = srsWithdrawal / 2;
    const srsEstimatedTax = tax.srsTax;
    const srsNetWithdrawal = Math.max(0, srsWithdrawal - srsEstimatedTax);
    const cpfContribution = inputs.includeCpf ? cpfContributionForYear(inputs, age) : { oa: 0, sa: 0, ma: 0, ra: 0, total: 0, employee: 0, employer: 0 };
    cpf.oa += cpfContribution.oa;
    cpf.ma += cpfContribution.ma;
    routeRetirementAllocation(inputs, cpf, age, cpfContribution.sa + cpfContribution.ra);
    const contributionMedisaveOverflow = inputs.includeCpf ? applyMedisaveCap(inputs, cpf, age) : 0;
    const cpfOaHousingUsage = inputs.includeCpf && age <= inputs.cpfOaHousingEndAge
      ? Math.min(cpf.oa, inputs.cpfOaHousingMonthly * 12)
      : 0;
    cpf.oa -= cpfOaHousingUsage;
    const housingCashPayment = inputs.includeCpf && age <= inputs.cpfOaHousingEndAge
      ? Math.max(0, inputs.cpfOaHousingMonthly * 12 - cpfOaHousingUsage) : 0;
    const insurance = insuranceForYear(inputs, age);
    const cpfMaMedicalPremium = Math.min(cpf.ma, insurance.medisaveEligible);
    cpf.ma -= cpfMaMedicalPremium;
    const insuranceCashPremium = insurance.total - cpfMaMedicalPremium;
    const insuranceCashExpense = additionalInsuranceCashExpense(inputs, age, cpfMaMedicalPremium);
    const topUp = retirementTopUpForYear(inputs, cpf, age, cashBalance
      + calculateAnnualContribution(inputs, age, inputs.cashSavingsContribution) + eventTotals.inflow
      - insuranceCashExpense - housingCashPayment - eventTotals.outflow);

    const selectedCpfRetirementSum = inputs.includeCpf
      ? cpfTargetForChoice(inputs.cpfRetirementSum, projectionYear(inputs, Math.max(age, 55)))
      : 0;
    const cpfLifeIncome = inputs.includeCpf && cpf.lifeStarted
      ? cpfLifeAnnual(inputs, cpf.lifeBase, inputs.cpfLifeStartAge, age)
      : 0;

    const openingCashSavings = Math.max(cashBalance, 0);
    const openingInvestments = Math.max(investmentBalance, 0);
    const investableOpeningBalance = openingCashSavings + openingInvestments;
    const cashContribution = calculateAnnualContribution(inputs, age, inputs.cashSavingsContribution);
    const investmentContribution = calculateAnnualContribution(inputs, age, inputs.investmentContribution);
    const lumpSum = inputs.includeLumpSum && age === inputs.lumpSumAge ? inputs.lumpSumAmount : 0;
    const investmentsBeforeGrowth = openingInvestments + investmentContribution + lumpSum;
    const investmentReturnRate = phase === "build-up"
      ? inputs.preRetirementInvestmentReturnRate
      : inputs.retirementReturnRate;
    const investmentGrowth = investmentsBeforeGrowth * percentToRate(investmentReturnRate);
    const passiveIncomeGenerated = phase === "retirement" && inputs.retirementIncomeMethod === "passive"
      ? investmentsBeforeGrowth * percentToRate(inputs.passiveIncomeYieldRate)
      : 0;
    const customIncomeGenerated = phase === "retirement" ? calculateCustomIncome(inputs, age) : 0;
    const healthcareCost = calculateHealthcareCost(inputs, age);
    const dependantSpending = phase === "retirement" ? dependantSpendingForYear(inputs.spendingProfile, age-inputs.currentAge, inputs.retirementSpendingInflationRate) : 0;
    const usualSpending = calculateSpendingNeed(inputs, age);
    const scenarioSpending = scenario && phase === "retirement"
      ? scenarioBudget(inputs.retirementSpendingAnnual, age - inputs.currentAge, scenario) * Math.pow(1 + percentToRate(inputs.retirementSpendingInflationRate), age - inputs.currentAge)
      : usualSpending;
    const spendingNeed = scenarioSpending + dependantSpending + healthcareCost + insuranceCashExpense + housingCashPayment;
    const retirementIncomeBeforeSrs = phase === "retirement"
      ? passiveIncomeGenerated + cpfLifeIncome + customIncomeGenerated + tax.otherIncome - tax.otherTax
      : 0;
    const srsIncomeUsed = phase === "retirement"
      ? Math.min(srsNetWithdrawal, Math.max(spendingNeed + eventTotals.outflow - retirementIncomeBeforeSrs, 0))
      : 0;
    const srsTransferToCash = Math.max(srsNetWithdrawal - srsIncomeUsed, 0);
    const cashBeforeGrowth = openingCashSavings + cashContribution + eventTotals.inflow + srsTransferToCash - topUp.applied;
    const savingsInterest = cashBeforeGrowth * percentToRate(inputs.cashInterestRate);
    const retirementIncome = phase === "retirement"
      ? retirementIncomeBeforeSrs + srsIncomeUsed
      : 0;
    const desiredWithdrawal = phase === "retirement"
      ? Math.max(0, calculateWithdrawal(inputs, investableOpeningBalance, retirementIncome, spendingNeed + eventTotals.outflow, age))
      : spendingNeed + eventTotals.outflow;
    const cashAvailableForWithdrawal = cashBeforeGrowth + savingsInterest;
    const investmentsAvailableForWithdrawal = investmentsBeforeGrowth + investmentGrowth;
    const cashWithdrawal = Math.min(desiredWithdrawal, cashAvailableForWithdrawal);
    const investmentWithdrawal = Math.min(
      Math.max(desiredWithdrawal - cashWithdrawal, 0),
      investmentsAvailableForWithdrawal
    );
    const gapAfterCashAndInvestments = Math.max(spendingNeed + eventTotals.outflow - retirementIncome - cashWithdrawal - investmentWithdrawal, 0);
    const canDrawCpf = inputs.includeCpf && age >= 55 && phase === "retirement";
    const cpfSaDrawdown = canDrawCpf ? Math.min(Math.max(0, cpf.sa - (cpf.saLocked ?? 0)), gapAfterCashAndInvestments) : 0;
    cpf.sa -= cpfSaDrawdown;
    const cpfOaDrawdown = canDrawCpf
      ? Math.min(cpf.oa, Math.max(gapAfterCashAndInvestments - cpfSaDrawdown, 0))
      : 0;
    cpf.oa -= cpfOaDrawdown;
    const cpfDrawdown = cpfSaDrawdown + cpfOaDrawdown;
    const withdrawal = cashWithdrawal + investmentWithdrawal + cpfDrawdown;
    const shortfall = phase === "retirement"
      ? Math.max(spendingNeed + eventTotals.outflow - retirementIncome - withdrawal, 0)
      : Math.max(spendingNeed + eventTotals.outflow - withdrawal, 0);
    const endingCashSavings = Math.max(cashAvailableForWithdrawal - cashWithdrawal, 0)
      + Math.max(0, retirementIncome - spendingNeed - eventTotals.outflow);
    const endingInvestments = Math.max(investmentsAvailableForWithdrawal - investmentWithdrawal, 0);

    if (inputs.includeCpf) {
      if (cpf.lifeStarted) {
        if (inputs.cpfLifePlan === "Basic") {
          cpf.ra = Math.max(0, cpf.ra - cpfLifeIncome);
          cpf.lifeReserve = cpf.ra;
        } else {
          cpf.lifeReserve = Math.max(0, cpf.lifeReserve - cpfLifeIncome);
        }
      }

      const interest = cpfInterest(cpf, age, cpf.lifeStarted, inputs.cpfLifePlan);
      accrueLockedSaInterest(cpf, interest.sa);
      cpf.oa += interest.oa;
      cpf.sa += interest.sa;
      cpf.ma += interest.ma;
      cpf.ra += interest.ra;
      applyMedisaveCap(inputs, cpf, age);
      if (inputs.cpfLifePlan === "Basic") cpf.lifeReserve = cpf.ra;
    }

    const cpfTotal = cpf.oa + cpf.sa + cpf.ma + cpf.ra;
    const endingBalance = endingCashSavings + endingInvestments + cpfTotal + srsBalance;

    rows.push({
      cpfRetirementTopUp: topUp.applied,
      cpfRetirementTopUpUnfilled: topUp.unfilled,
      insurancePremiumTotal: insurance.total,
      insuranceCashPremium,
      insuranceCashExpense,
      housingCashPayment,
      age,
      yearIndex: age - inputs.currentAge,
      phase,
      openingBalance: investableOpeningBalance + cpfTotal + srsOpeningBalance,
      openingCashSavings,
      openingInvestments,
      cashContribution,
      investmentContribution,
      lumpSum,
      oneTimeInflow: eventTotals.inflow,
      oneTimeOutflow: eventTotals.outflow,
      savingsInterest,
      investmentGrowth,
      activeIncomeAnnual: activeIncome,
      cpfEmployeeContribution: cpfContribution.employee,
      cpfEmployerContribution: cpfContribution.employer,
      cpfTotalContribution: cpfContribution.total,
      cpfOaContribution: cpfContribution.oa,
      cpfSaContribution: cpfContribution.sa,
      cpfMaContribution: cpfContribution.ma,
      cpfRaContribution: cpfContribution.ra,
      medisaveOverflow: contributionMedisaveOverflow,
      cpfOaHousingUsage,
      cpfMaMedicalPremium,
      passiveIncomeGenerated,
      cpfLifeIncome,
      customIncomeGenerated,
      srsContribution,
      srsGrowth,
      srsWithdrawal,
      srsTaxableAmount,
      dependantSpending,
      otherTaxableIncome: tax.otherIncome,
      otherIncomeTax: tax.otherTax,
      totalIncomeTax: tax.totalTax,
      srsEstimatedTax,
      srsNetWithdrawal,
      srsTransferToCash,
      srsBalance,
      healthcareCost,
      spendingNeed,
      cashWithdrawal,
      investmentWithdrawal,
      cpfSaDrawdown,
      cpfOaDrawdown,
      cpfDrawdown,
      withdrawal,
      shortfall,
      endingCashSavings,
      endingInvestments,
      cpfOa: cpf.oa,
      cpfSa: cpf.sa,
      cpfMa: cpf.ma,
      cpfRa: cpf.ra,
      cpfLifeReserve: cpf.lifeReserve,
      cpfTotal,
      selectedCpfRetirementSum,
      endingBalance,
      funded: shortfall <= 0
    });

    cashBalance = endingCashSavings;
    investmentBalance = endingInvestments;
  }

  const finalRow = rows[rows.length - 1];
  const firstShortfall = rows.find((row) => row.phase === "retirement" && row.shortfall > 0);
  const peakRow = rows.reduce((best, row) => (row.endingBalance > best.endingBalance ? row : best), rows[0]);
  const totalContributed = rows.reduce((sum, row) => sum + row.cashContribution + row.investmentContribution + row.lumpSum, 0);
  const totalSavingsInterest = rows.reduce((sum, row) => sum + row.savingsInterest, 0);
  const totalGrowth = rows.reduce((sum, row) => sum + row.investmentGrowth, 0);
  const totalCpfContributions = rows.reduce((sum, row) => sum + row.cpfTotalContribution, 0);
  const totalWithdrawn = rows.reduce((sum, row) => sum + row.withdrawal, 0);
  const totalCpfDrawdown = rows.reduce((sum, row) => sum + row.cpfDrawdown, 0);
  const totalPassiveIncome = rows.reduce((sum, row) => sum + row.passiveIncomeGenerated, 0);
  const totalCpfLifeIncome = rows.reduce((sum, row) => sum + row.cpfLifeIncome, 0);
  const totalCustomIncome = rows.reduce((sum, row) => sum + row.customIncomeGenerated, 0);
  const totalSrsContributions = rows.reduce((sum, row) => sum + row.srsContribution, 0);
  const totalSrsGrowth = rows.reduce((sum, row) => sum + row.srsGrowth, 0);
  const totalSrsWithdrawals = rows.reduce((sum, row) => sum + row.srsWithdrawal, 0);
  const totalSrsEstimatedTax = rows.reduce((sum, row) => sum + row.srsEstimatedTax, 0);
  const totalSrsNetWithdrawals = rows.reduce((sum, row) => sum + row.srsNetWithdrawal, 0);
  const totalHealthcareCosts = rows.reduce((sum, row) => sum + row.healthcareCost, 0);
  const totalShortfall = rows.reduce((sum, row) => sum + row.shortfall, 0);
  const totalRetirementNeed = rows.reduce(
    (sum, row) => sum + (row.phase === "retirement" ? row.spendingNeed + row.oneTimeOutflow : 0),
    0
  );
  const totalFundedRetirementNeed = Math.max(0, totalRetirementNeed - totalShortfall);
  const readinessPercent = totalRetirementNeed > 0
    ? Math.min(100, (totalFundedRetirementNeed / totalRetirementNeed) * 100)
    : 100;
  const additionalMonthly = additionalMonthlyRequired(inputs, rows);
  const extraMonthlyCashSavingsRequired = additionalMonthlyRequiredAtRate(inputs, rows, inputs.cashInterestRate);
  const monthlySpendingReduction = monthlySpendingReductionRequired(inputs, rows);
  const retirementRow = rows.find((row) => row.age === inputs.retirementAge);
  const retirementIncomeAtStart = (retirementRow?.passiveIncomeGenerated ?? 0)
    + (retirementRow?.cpfLifeIncome ?? 0)
    + (retirementRow?.customIncomeGenerated ?? 0)
    + (retirementRow?.srsNetWithdrawal ?? 0)
    + (retirementRow?.otherTaxableIncome ?? 0) - (retirementRow?.otherIncomeTax ?? 0);
  const incomeCoverageAtRetirement = retirementRow && retirementRow.spendingNeed > 0
    ? Math.min(100, (retirementIncomeAtStart + retirementRow.withdrawal) / retirementRow.spendingNeed * 100)
    : 100;
  const cpfLifeStartRow = rows.find((row) => row.age === inputs.cpfLifeStartAge);
  const cpfRetirementSumYear = projectionYear(inputs, Math.max(inputs.currentAge, 55));
  const cpfRetirementSumsAt55 = retirementSumsForYear(cpfRetirementSumYear);
  const cpfFundingRowAt55 = rows.find((row) => row.age === 55) ?? rows.find((row) => row.age >= 55) ?? rows[0];
  const projectedCpfOaAt55 = inputs.includeCpf ? (cpfFundingRowAt55?.cpfOa ?? 0) : 0;
  const projectedCpfRaAt55 = inputs.includeCpf
    ? (cpfFundingRowAt55?.cpfRa ?? 0) + (cpfFundingRowAt55?.cpfLifeReserve ?? 0)
    : 0;
  const projectedCpfMaAt55 = inputs.includeCpf ? (cpfFundingRowAt55?.cpfMa ?? 0) : 0;
  const projectedCpfRetirementFundingAt55 = inputs.includeCpf
    ? projectedCpfRaAt55
    : 0;
  const availableOaTransferToRaAt55 = inputs.includeCpf
    ? Math.min(
      projectedCpfOaAt55,
      Math.max(0, cpfRetirementSumsAt55.ers - projectedCpfRaAt55)
    )
    : 0;
  const estimatedCpfWithdrawableAt55 = inputs.includeCpf
    ? Math.max(0, projectedCpfOaAt55)
    : 0;
  const cpfRetirementSumShortfallAt55 = inputs.includeCpf
    ? Math.max(0, cpfTargetForChoice(inputs.cpfRetirementSum, cpfRetirementSumYear) - projectedCpfRetirementFundingAt55)
    : 0;
  const cpfRetirementSumExcessAt55 = inputs.includeCpf
    ? Math.max(0, projectedCpfRetirementFundingAt55 - cpfRetirementSumsAt55.frs)
    : 0;
  const cpfRetirementSumTierAt55: RetirementSummary["cpfRetirementSumTierAt55"] = !inputs.includeCpf
    ? "Below BRS"
    : projectedCpfRetirementFundingAt55 >= cpfRetirementSumsAt55.ers
      ? "ERS Met"
      : projectedCpfRetirementFundingAt55 >= cpfRetirementSumsAt55.frs
        ? "FRS Met"
        : projectedCpfRetirementFundingAt55 >= cpfRetirementSumsAt55.brs
          ? "BRS Met"
          : "Below BRS";

  const summary: RetirementSummary = {
    status: firstShortfall ? "not-ready" : "ready",
    headline: firstShortfall
      ? `Not ready yet: shortfall starts at age ${firstShortfall.age}`
      : `Ready through age ${inputs.endAge}`,
    readinessPercent,
    additionalMonthlyRequired: additionalMonthly,
    extraMonthlyCashSavingsRequired,
    extraMonthlyInvestmentRequired: additionalMonthly,
    monthlySpendingReductionRequired: monthlySpendingReduction,
    runwayAge: firstShortfall ? Math.max(inputs.retirementAge, firstShortfall.age - 1) : inputs.endAge,
    finalBalance: finalRow.endingBalance,
    peakBalance: peakRow.endingBalance,
    peakBalanceAge: peakRow.age,
    totalRetirementNeed,
    totalFundedRetirementNeed,
    firstShortfallAge: firstShortfall?.age ?? null,
    totalContributed,
    totalSavingsInterest,
    totalGrowth,
    totalCpfContributions,
    totalWithdrawn,
    totalCpfDrawdown,
    totalPassiveIncome,
    totalCpfLifeIncome,
    totalCustomIncome,
    totalSrsContributions,
    totalSrsGrowth,
    totalSrsWithdrawals,
    totalSrsEstimatedTax,
    totalSrsNetWithdrawals,
    totalHealthcareCosts,
    totalShortfall,
    incomeCoverageAtRetirement,
    cpfLifeMonthlyAtStart: (cpfLifeStartRow?.cpfLifeIncome ?? 0) / 12,
    cpfRetirementSumAt55: cpfTargetForChoice(inputs.cpfRetirementSum, cpfRetirementSumYear),
    cpfBasicRetirementSumAt55: cpfRetirementSumsAt55.brs,
    cpfFullRetirementSumAt55: cpfRetirementSumsAt55.frs,
    cpfEnhancedRetirementSumAt55: cpfRetirementSumsAt55.ers,
    projectedCpfRetirementFundingAt55,
    projectedCpfOaAt55,
    projectedCpfRaAt55,
    projectedCpfMaAt55,
    availableOaTransferToRaAt55,
    estimatedCpfWithdrawableAt55,
    cpfRetirementSumShortfallAt55,
    cpfRetirementSumExcessAt55,
    cpfRetirementSumTierAt55
  };

  return { rows, summary };
}
