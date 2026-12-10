import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SpendingRoom } from "./components/SpendingRoom";
import { RetirementComparison } from "./components/RetirementComparison";
import { ShortfallPlanner } from "./components/ShortfallPlanner";
import "./rates.css";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { BadgeCheck, Calculator, CircleHelp, Home, Moon, Pencil, Plus, RotateCcw, ShieldCheck, Sparkles, Sun, Trash2 } from "lucide-react";
import { RetirementWelcome } from "./components/RetirementWelcome";
import { YearTable as ResponsiveYearTable } from "./components/YearTable";
import { RateAssumptions } from "./components/RateAssumptions";
import { SrsPlanner } from "./components/SrsPlanner";
import { ExcelDownload } from "./components/ExcelDownload";
import { ResultNavigation } from "./components/ResultNavigation";
import { ReadinessScore } from "./components/ReadinessScore";
import { OnboardingWizard } from "./components/OnboardingWizard";
import { CouplePlanner } from "./components/CouplePlanner";
import { CpfExtrasQuiz } from "./components/CpfExtrasQuiz";
import { CpfPlanningPreview, MedisaveBalanceQuestion } from "./components/CpfPlanningPreview";
import { ProjectionProcessing } from "./components/ProjectionProcessing";
import {
  cpfContributionForYear,
  defaultInputs,
  projectRetirement,
  srsContributionCap,
  srsPrescribedRetirementAge
} from "./utils/projection";
import { formatCurrency, formatNumber, formatPercent } from "./utils/formatters";
import { buildRetirementFundingRows, convertFundingRowsToTodayDollars, type FundingValueMode } from "./utils/fundingChart";
import { meaningfulChartItems } from "./utils/chartTooltip";
import { projectionProcessingDuration } from "./utils/processing";
import type { OnboardingAnswers } from "./onboarding";
import type {
  CpfLifePlan,
  CpfPrRateType,
  CpfPrYear,
  CpfResidencyStatus,
  CpfWorkStatus,
  CustomIncomeFrequency,
  CustomIncomeGrowthMode,
  CustomIncomeStream,
  OneTimeEventDirection,
  OneTimeFinancialEvent,
  RetirementIncomeMethod,
  RetirementInputs,
  RetirementLifestylePreset,
  RetirementSumChoice,
  SrsFirstContributionPeriod,
  SrsResidencyStatus,
  SrsWithdrawalStrategy
} from "./types";

const lifestylePresets: Array<{
  id: Exclude<RetirementLifestylePreset, "Custom">;
  label: string;
  monthlyAmount: number;
  note: string;
  breakdown: Array<{ label: string; share: number }>;
}> = [
  {
    id: "Essential",
    label: "Essential",
    monthlyAmount: 2_500,
    note: "A practical baseline for food, transport, utilities, basic leisure, and a built-in health buffer.",
    breakdown: [
      { label: "Daily living", share: 45 },
      { label: "Housing and utilities", share: 20 },
      { label: "Transport", share: 12 },
      { label: "Healthcare buffer", share: 13 },
      { label: "Leisure and family", share: 10 }
    ]
  },
  {
    id: "Comfortable",
    label: "Comfortable",
    monthlyAmount: 3_500,
    note: "A balanced target for regular dining, hobbies, family support, medical buffer, and local leisure.",
    breakdown: [
      { label: "Daily living", share: 36 },
      { label: "Housing and utilities", share: 18 },
      { label: "Transport", share: 12 },
      { label: "Healthcare buffer", share: 16 },
      { label: "Leisure and family", share: 18 }
    ]
  },
  {
    id: "Luxurious",
    label: "More flexibility",
    monthlyAmount: 5_500,
    note: "More room for travel, hobbies, family support, and wider discretionary choices.",
    breakdown: [
      { label: "Daily living", share: 28 },
      { label: "Housing and utilities", share: 16 },
      { label: "Transport", share: 12 },
      { label: "Healthcare buffer", share: 18 },
      { label: "Travel and lifestyle", share: 26 }
    ]
  }
];

function numberValue(value: number) {
  return Number.isFinite(value) ? String(value) : "";
}

function annualToMonthly(value: number) {
  return Number.isFinite(value) ? value / 12 : 0;
}

function monthlyToAnnual(value: number) {
  return Number.isFinite(value) ? value * 12 : 0;
}

function NumberField({
  label,
  helper,
  value,
  onChange,
  prefix,
  suffix,
  min = 0,
  step = 1
}: {
  label: string;
  helper?: string;
  value: number;
  onChange: (value: number) => void;
  prefix?: string;
  suffix?: string;
  min?: number;
  step?: number;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="field__input">
        {prefix ? <b>{prefix}</b> : null}
        <input
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={numberValue(value)}
          onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))}
        />
        {suffix ? <b>{suffix}</b> : null}
      </div>
      {helper ? <small>{helper}</small> : null}
    </label>
  );
}

function SelectField<T extends string>({
  label,
  helper,
  value,
  options,
  labels,
  onChange
}: {
  label: string;
  helper?: string;
  value: T;
  options: readonly T[];
  labels?: Partial<Record<T, string>>;
  onChange: (value: T) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels?.[option] ?? option}
          </option>
        ))}
      </select>
      {helper ? <small>{helper}</small> : null}
    </label>
  );
}

function TextField({
  label,
  helper,
  value,
  onChange,
  placeholder
}: {
  label: string;
  helper?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {helper ? <small>{helper}</small> : null}
    </label>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button className={`toggle-row ${checked ? "is-on" : ""}`} type="button" onClick={() => onChange(!checked)}>
      <span>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <i aria-hidden="true" />
    </button>
  );
}

function InfoTip({ text }: { text: string }) {
  return (
    <button className="info-tip" type="button" aria-label={text} data-tooltip={text}>
      <CircleHelp size={17} />
    </button>
  );
}

function Section({
  number,
  title,
  helper,
  children
}: {
  number: string;
  title: string;
  helper: string;
  children: ReactNode;
}) {
  return (
    <section className="section-card">
      <div className="section-card__header">
        <span>{number}</span>
        <div>
          <h2>{title}</h2>
          <p>{helper}</p>
        </div>
      </div>
      <div className="section-card__body">{children}</div>
    </section>
  );
}

function MetricCard({
  label,
  value,
  note,
  tone = "neutral"
}: {
  label: string;
  value: string;
  note: string;
  tone?: "neutral" | "good" | "warn" | "blue";
}) {
  return (
    <article className={`metric-card metric-card--${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function GapOptionCard({
  label,
  value,
  note,
  tone = "blue"
}: {
  label: string;
  value: string;
  note: string;
  tone?: "good" | "warn" | "blue";
}) {
  return (
    <article className={`gap-option gap-option--${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: any[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  const visibleItems = meaningfulChartItems(payload);
  return (
    <div className="chart-tooltip">
      <strong>Age {label}</strong>
      {visibleItems.length ? visibleItems.map((item) => (
        <div key={item.dataKey} style={{ color: item.color }}>
          <span>{item.name}</span>
          <b>{formatCurrency(Number(item.value))}</b>
        </div>
      )) : <small>No amount in this category</small>}
    </div>
  );
}

function FundingChartTooltip({ active, payload, label }: { active?: boolean; payload?: any[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  const spending = Number(payload[0]?.payload?.spending ?? 0);
  const visibleItems = meaningfulChartItems(payload);
  return (
    <div className="chart-tooltip chart-tooltip--funding">
      <strong>Age {label}</strong>
      <div className="chart-tooltip__total">
        <span>Total retirement spending needed</span>
        <b>{formatCurrency(spending)}</b>
      </div>
      {visibleItems.length ? visibleItems.map((item) => (
        <div key={item.dataKey} style={{ color: item.color }}>
          <span>{item.name}</span>
          <b>{formatCurrency(Number(item.value))}</b>
        </div>
      )) : <small>No funding source used in this year</small>}
    </div>
  );
}

function ChartLegend({ items }: { items: { label: string; className: string }[] }) {
  return (
    <div className="chart-legend">
      {items.map((item) => (
        <span key={item.label}>
          <i className={item.className} aria-hidden="true" />
          {item.label}
        </span>
      ))}
    </div>
  );
}

type ThemePreference = "light" | "dark";
type AppMode = "onboarding" | "processing" | "results" | "edit";
type ExperienceMode = "individual" | "couple";

function getInitialTheme(): ThemePreference {
  if (typeof window === "undefined") return "light";
  const savedTheme = window.localStorage.getItem("retirement-readiness-theme");
  if (savedTheme === "light" || savedTheme === "dark") return savedTheme;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function createCustomIncomeStream(inputs: RetirementInputs): CustomIncomeStream {
  return {
    id: `income-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: "Retirement plan payout",
    startAge: inputs.retirementAge,
    endAge: inputs.endAge,
    amount: 0,
    frequency: "monthly",
    growthMode: "fixed",
    annualIncreaseRate: 0
  };
}

function createOneTimeEvent(inputs: RetirementInputs): OneTimeFinancialEvent {
  return {
    id: `event-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: "",
    age: Math.max(inputs.currentAge, inputs.retirementAge),
    amount: 0,
    direction: "outflow"
  };
}

export default function App() {
  const [showHome, setShowHome] = useState(false);
  const [shortfallMode, setShortfallMode] = useState<"quick" | "from-results" | null>(null);
  const shortfallReturn = useRef<{ scroll: number; focus: HTMLElement | null }>({ scroll: 0, focus: null });
  function openShortfall(mode: "quick" | "from-results") {
    shortfallReturn.current = { scroll: window.scrollY, focus: document.activeElement as HTMLElement | null };
    setShortfallMode(mode);
  }
  function closeShortfall() {
    setShortfallMode(null);
    requestAnimationFrame(() => {
      window.scrollTo({ top: shortfallReturn.current.scroll, behavior: "instant" });
      shortfallReturn.current.focus?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    if (!shortfallMode) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    document.querySelector<HTMLElement>(".shortfall-title h2")?.focus({ preventScroll: true });
  }, [shortfallMode]);
  const homeReturn = useRef<{ scroll: number; focus: HTMLElement | null }>({ scroll: 0, focus: null });
  function goHome() {
    homeReturn.current = { scroll: window.scrollY, focus: document.activeElement as HTMLElement | null };
    setShowHome(true);
  }
  function resumeFromHome() {
    setShowHome(false);
    requestAnimationFrame(() => { window.scrollTo({ top: homeReturn.current.scroll, behavior: "instant" }); homeReturn.current.focus?.focus({ preventScroll: true }); });
  }
  useEffect(() => {
    if (!showHome) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    document.querySelector<HTMLElement>("[data-home-screen] #welcome-title")?.focus({ preventScroll: true });
  }, [showHome]);
  const [inputs, setInputs] = useState<RetirementInputs>(defaultInputs);
  const [showTable, setShowTable] = useState(false);
  const [fundingValueMode, setFundingValueMode] = useState<FundingValueMode>("future");
  const [selectedFundingAge, setSelectedFundingAge] = useState(defaultInputs.retirementAge);
  const [theme, setTheme] = useState<ThemePreference>(getInitialTheme);
  const [quizActive, setQuizActive] = useState(false);
  const [appMode, setAppMode] = useState<AppMode>("onboarding");
  const [experienceMode, setExperienceMode] = useState<ExperienceMode>("individual");
  const [onboardingAnswers, setOnboardingAnswers] = useState<OnboardingAnswers | null>(null);
  const projection = useMemo(() => projectRetirement(inputs), [inputs]);
  const roomPlan = useMemo(() => ({ individual: inputs }), [inputs]);
  const processingDuration = useMemo(() => projectionProcessingDuration(inputs), [inputs]);
  const cpfPreview = cpfContributionForYear(inputs, inputs.currentAge);
  const retirementRow = projection.rows.find((row) => row.age === inputs.retirementAge);
  const monthlyRetirementSpendingToday = annualToMonthly(inputs.retirementSpendingAnnual);
  const yearsUntilRetirement = Math.max(0, inputs.retirementAge - inputs.currentAge);
  const projectedMonthlyRetirementSpending =
    monthlyRetirementSpendingToday * Math.pow(1 + inputs.retirementSpendingInflationRate / 100, yearsUntilRetirement);
  const cpfLifeBridgeYears = Math.max(0, inputs.cpfLifeStartAge - inputs.retirementAge);
  const selectedLifestylePreset = lifestylePresets.find((preset) => preset.id === inputs.retirementLifestylePreset);
  const projectedMonthlyGoalAtRetirement = projectedMonthlyRetirementSpending;
  const nominalFundingRows = useMemo(() => buildRetirementFundingRows(projection.rows), [projection.rows]);
  const fundingRows = useMemo(
    () => fundingValueMode === "today"
      ? convertFundingRowsToTodayDollars(nominalFundingRows, inputs.currentAge, inputs.retirementSpendingInflationRate)
      : nominalFundingRows,
    [fundingValueMode, inputs.currentAge, inputs.retirementSpendingInflationRate, nominalFundingRows]
  );
  const selectedFundingRow = fundingRows.find((row) => row.age === selectedFundingAge) ?? fundingRows[0];

  const chartRows = projection.rows.map((row) => ({
    age: row.age,
    totalWealth: Math.round(row.endingBalance),
    cash: Math.round(row.endingCashSavings),
    investments: Math.round(row.endingInvestments),
    cpfOa: Math.round(row.cpfOa),
    cpfSa: Math.round(row.cpfSa),
    cpfRa: Math.round(row.cpfRa + row.cpfLifeReserve),
    cpfMa: Math.round(row.cpfMa),
    srs: Math.round(row.srsBalance),
    cpfLifeIncome: Math.round(row.cpfLifeIncome),
    passiveIncome: Math.round(row.passiveIncomeGenerated),
    customIncome: Math.round(row.customIncomeGenerated),
    srsIncome: Math.round(row.srsNetWithdrawal),
    healthcareCost: Math.round(row.healthcareCost),
    income: Math.round(row.passiveIncomeGenerated + row.cpfLifeIncome + row.customIncomeGenerated + row.srsNetWithdrawal + row.otherTaxableIncome - row.otherIncomeTax),
    spending: Math.round(row.spendingNeed),
    cashWithdrawal: Math.round(row.cashWithdrawal),
    investmentWithdrawal: Math.round(row.investmentWithdrawal),
    cpfDrawdown: Math.round(row.cpfDrawdown),
    shortfall: Math.round(row.shortfall)
  }));

  useEffect(() => {
    if (!nominalFundingRows.some((row) => row.age === selectedFundingAge)) {
      setSelectedFundingAge(nominalFundingRows[0]?.age ?? inputs.retirementAge);
    }
  }, [inputs.retirementAge, nominalFundingRows, selectedFundingAge]);


  const resultHeadline = projection.summary.status === "ready"
    ? `Projected spending remains funded through age ${inputs.endAge}`
    : projection.summary.firstShortfallAge
      ? `A projected funding gap begins around age ${projection.summary.firstShortfallAge}`
      : "The current assumptions show a retirement funding gap";

  const planningRates = (compact: boolean) => <RateAssumptions compact={compact} value={inputs} readiness={projection.summary.readinessPercent}
    onChange={patch => {
      setInputs(current => ({ ...current, ...patch }));
      if (patch.currentInvestments !== undefined) setOnboardingAnswers(current => current ? { ...current, unknownBalances: current.unknownBalances?.filter(label => label !== "Investments") } : current);
    }} incomeActive={inputs.retirementIncomeMethod === "passive"} monthlyContribution={inputs.investmentContribution} />;

  const resultInsights = useMemo(() => {
    const years = Math.max(0, inputs.retirementAge - inputs.currentAge);
    const monthlyContributions = inputs.cashSavingsContribution + inputs.investmentContribution;
    const insights: Array<{ title: string; body: string; tone: "blue" | "good" | "warn" }> = [
      {
        title: "Your lifestyle target changes with time",
        body: `${formatCurrency(monthlyRetirementSpendingToday)} per month in today's dollars becomes approximately ${formatCurrency(projectedMonthlyRetirementSpending)} per month at age ${inputs.retirementAge} using ${formatPercent(inputs.retirementSpendingInflationRate)} inflation.`,
        tone: "blue"
      },
      {
        title: `${years} accumulation year${years === 1 ? "" : "s"} in this scenario`,
        body: monthlyContributions > 0
          ? `The projection includes ${formatCurrency(monthlyContributions)} of combined monthly cash and investment contributions until age ${inputs.retirementAge}.`
          : "The projection does not assume any new monthly contributions, so it shows what the resources already entered may support.",
        tone: monthlyContributions > 0 ? "good" : "warn"
      }
    ];

    if (!inputs.includeCpf) {
      insights.push({
        title: "CPF is excluded in this view",
        body: "You chose a non-CPF view, so this result uses cash and investments only. You can include CPF balances, contributions and CPF LIFE later from Edit assumptions.",
        tone: "warn"
      });
    } else if (cpfLifeBridgeYears > 0) {
      insights.push({
        title: `${cpfLifeBridgeYears}-year bridge before CPF LIFE`,
        body: `Retirement begins at age ${inputs.retirementAge}, while CPF LIFE starts at age ${inputs.cpfLifeStartAge}. The model uses other available resources during the intervening years.`,
        tone: "blue"
      });
    }

    if (inputs.includeCpf && inputs.retirementTopUp?.enabled) {
      const paid = projection.rows.reduce((sum, row) => sum + row.cpfRetirementTopUp, 0);
      const unfilled = projection.rows.reduce((sum, row) => sum + row.cpfRetirementTopUpUnfilled, 0);
      insights.push({ title: unfilled > 0 ? "Some planned CPF top-ups could not be made" : "Retirement-only cash top-ups included",
        body: `${formatCurrency(paid)} is transferred from cash to SA/RA over the projection. ${unfilled > 0 ? `${formatCurrency(unfilled)} is not credited because of cash availability or estimated top-up limits. ` : ""}These top-ups stay locked for retirement payouts; no tax refunds are assumed.`, tone: unfilled > 0 ? "warn" : "blue" });
    }
    if (inputs.includeCpf && inputs.insuranceEstimate?.enabled) {
      insights.push({ title: "Insurance follows your budget choices", body: "MediSave is deducted within withdrawal limits. Ordinary cash premiums are added only when not already budgeted; an unpaid MediSave portion is always extra. Allowance mode does not estimate private IP cash premiums. See Insurance in the year table for the split.", tone: "blue" });
    }
    const earlyGap = projection.rows.find(row => row.phase === "build-up" && row.shortfall > 0);
    if (earlyGap) insights.push({ title: `Funding gap before retirement at age ${earlyGap.age}`, body: "Projected savings cannot cover some housing, insurance or event costs before retirement. Review the annual cash flows as well as the retirement readiness percentage.", tone: "warn" });
    return insights;
  }, [cpfLifeBridgeYears, inputs, projection.rows, monthlyRetirementSpendingToday, projectedMonthlyRetirementSpending]);

  function updateInput<K extends keyof RetirementInputs>(key: K, value: RetirementInputs[K]) {
    setInputs((current) => ({
      ...current,
      [key]: value,
      ...(key === "retirementAge" && current.srsContributionEndAge === current.retirementAge
        ? { srsContributionEndAge: Number(value) }
        : {}),
      ...(["currentInvestments", "preRetirementInvestmentReturnRate"].includes(key) ? { investmentMix: undefined } : {}),
      ...(["retirementReturnRate", "passiveIncomeYieldRate", "retirementIncomeMethod"].includes(key) ? { retirementInvestmentMix: undefined } : {})
    }));
    const reviewedBalance = key === "currentCashSavings" ? "Cash" : key === "currentInvestments" ? "Investments" : ["cpfOa", "cpfSa", "cpfRa", "cpfMa", "includeCpf"].includes(key) ? "Current CPF" : null;
    if (reviewedBalance) setOnboardingAnswers((current) => current ? { ...current, unknownBalances: current.unknownBalances?.filter((label) => label !== reviewedBalance) } : current);
  }

  function completeOnboarding(nextInputs: RetirementInputs, answers: OnboardingAnswers) {
    setInputs(nextInputs);
    setOnboardingAnswers(answers);
    setShowTable(false);
    setAppMode("processing");
  }

  function exploreSample() {
    setInputs(defaultInputs);
    setOnboardingAnswers(null);
    setShowTable(false);
    setAppMode("processing");
  }

  function startOver() {
    setInputs(defaultInputs);
    setOnboardingAnswers(null);
    setShowTable(false);
    setAppMode("onboarding");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showResults() {
    setAppMode("results");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateSrsFirstContributionPeriod(value: SrsFirstContributionPeriod) {
    setInputs((current) => {
      const minimumAge = srsPrescribedRetirementAge({ srsFirstContributionPeriod: value });
      return {
        ...current,
        srsFirstContributionPeriod: value,
        srsFirstWithdrawalAge: Math.max(current.srsFirstWithdrawalAge, minimumAge)
      };
    });
  }

  function addCustomIncomeStream() {
    setInputs((current) => ({
      ...current,
      customIncomeStreams: [...current.customIncomeStreams, createCustomIncomeStream(current)]
    }));
  }

  function updateCustomIncomeStream(id: string, patch: Partial<CustomIncomeStream>) {
    setInputs((current) => ({
      ...current,
      customIncomeStreams: current.customIncomeStreams.map((stream) => (
        stream.id === id ? { ...stream, ...patch } : stream
      ))
    }));
  }

  function removeCustomIncomeStream(id: string) {
    setInputs((current) => ({
      ...current,
      customIncomeStreams: current.customIncomeStreams.filter((stream) => stream.id !== id)
    }));
  }

  function addOneTimeEvent() {
    setInputs((current) => ({
      ...current,
      oneTimeEvents: [...current.oneTimeEvents, createOneTimeEvent(current)]
    }));
  }

  function updateOneTimeEvent(id: string, patch: Partial<OneTimeFinancialEvent>) {
    setInputs((current) => ({
      ...current,
      oneTimeEvents: current.oneTimeEvents.map((event) => (
        event.id === id ? { ...event, ...patch } : event
      ))
    }));
  }

  function removeOneTimeEvent(id: string) {
    setInputs((current) => ({
      ...current,
      oneTimeEvents: current.oneTimeEvents.filter((event) => event.id !== id)
    }));
  }

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("retirement-readiness-theme", theme);
  }, [theme]);

  const shortfallScreen = shortfallMode ? <ShortfallPlanner
    seed={shortfallMode === "from-results" ? inputs : undefined}
    missing={shortfallMode === "from-results" ? (onboardingAnswers?.unknownBalances ?? []).map(label => label === "Cash" ? "cash savings" : label === "Investments" ? "retirement investments" : "current CPF balances") : []}
    onBack={closeShortfall} themeControl={<button className="theme-toggle" type="button" onClick={() => setTheme(current => current === "dark" ? "light" : "dark")} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}{theme === "dark" ? "Light" : "Dark"}</button>}
  /> : null;

  const homeScreen = showHome ? <main className="app-shell app-shell--landing" data-home-screen hidden={Boolean(shortfallMode)}>
    <section className="hero"><h1>Retirement<wbr />Readiness</h1><button className="theme-toggle" type="button" onClick={() => setTheme(current => current === "dark" ? "light" : "dark")} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}{theme === "dark" ? "Light" : "Dark"}</button></section>
    <RetirementWelcome resume onStart={resumeFromHome} onShortfall={() => openShortfall("quick")} />
  </main> : null;

  if (experienceMode === "couple") {
    return (
      <>{shortfallScreen}{homeScreen}<main className="app-shell app-shell--compact" hidden={showHome || Boolean(shortfallMode)}>
        <section className="hero">
          <div>
            <p className="eyebrow">Simple Singapore Retirement Checkup</p>
            <h1>Retirement<wbr />Readiness</h1>
            <p>Bring two individual CPF and SRS journeys into one clear household retirement picture.</p>
          </div>
          <div className="hero-actions">
            <button className="secondary-action" type="button" onClick={goHome} title="Home"><Home size={18} /> Home</button>
            <button className="theme-toggle" type="button" onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
              {theme === "dark" ? "Light" : "Dark"}
            </button>
          </div>
        </section>
        <CouplePlanner onExit={() => {
          setExperienceMode("individual");
          setInputs(defaultInputs);
          setOnboardingAnswers(null);
          setShowTable(false);
          setAppMode("onboarding");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }} />
      </main></>
    );
  }

  return (
    <>{shortfallScreen}{homeScreen}<main hidden={showHome || Boolean(shortfallMode)} className={`app-shell ${quizActive || appMode !== "onboarding" ? "app-shell--compact" : "app-shell--landing"}`}>
      <section className="hero">
        <div>
          {quizActive || appMode !== "onboarding" ? <p className="eyebrow">Simple Singapore Retirement Checkup</p> : null}
          <h1>Retirement<wbr />Readiness</h1>
          {quizActive || appMode !== "onboarding" ? <p>
            {appMode === "onboarding"
              ? "Start with a few guided questions, then explore what your assumptions could mean for retirement."
              : appMode === "edit"
                ? "Refine the detailed assumptions behind your retirement projection."
                : "Explore your result first, then change the assumptions that matter to you."}
          </p> : null}
        </div>
        <div className="hero-actions">
          {quizActive || appMode !== "onboarding" ? <button className="secondary-action" type="button" onClick={goHome} title="Home"><Home size={18} /> Home</button> : null}
          <button
            className="theme-toggle"
            type="button"
            onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            {theme === "dark" ? "Light" : "Dark"}
          </button>
          {appMode === "results" || appMode === "edit" ? (
            <button className="secondary-action" type="button" onClick={startOver}>
              <RotateCcw size={18} /> Start over
            </button>
          ) : null}
        </div>
      </section>


      {appMode === "onboarding" ? (
        <OnboardingWizard onActiveChange={setQuizActive} initialInputs={defaultInputs} onComplete={completeOnboarding} onExploreSample={exploreSample} onPlanTogether={() => setExperienceMode("couple")} onShortfall={() => openShortfall("quick")} />
      ) : null}

      {appMode === "processing" ? (
        <ProjectionProcessing duration={processingDuration} onComplete={() => {
          setAppMode("results");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }} />
      ) : null}

      {appMode === "edit" ? <>
      {planningRates(false)}
      <div className="edit-mode-header">
        <div><p className="eyebrow">Edit assumptions</p><h2>Fine-tune your retirement picture.</h2><p>Changes recalculate immediately. Return to the outcome when you are ready.</p></div>
        <button className="primary-action" type="button" onClick={showResults}><BadgeCheck size={18} /> View updated result</button>
      </div>
      <div className="page-grid page-grid--edit">
        <div className="input-flow">
          <Section number="1" title="About You" helper="These ages decide when saving stops, retirement spending starts, and when CPF LIFE begins.">
            <div className="field-grid">
              <NumberField
                label="Current Age"
                helper="Required to anchor the projection. The sample starts at age 30."
                value={inputs.currentAge}
                onChange={(value) => updateInput("currentAge", value)}
              />
              <NumberField label="Retirement Age" value={inputs.retirementAge} onChange={(value) => updateInput("retirementAge", value)} />
              <NumberField label="Project Until Age" helper="Use 90 or 100 if unsure." value={inputs.endAge} onChange={(value) => updateInput("endAge", value)} />
            </div>
          </Section>

          <Section number="2" title="Your Retirement Goal" helper="Start with the spending target. This immediately shows how inflation changes the number by retirement age.">
            <div className="lifestyle-grid" aria-label="Retirement lifestyle presets">
              {lifestylePresets.map((preset) => (
                <button
                  className={`lifestyle-card ${inputs.retirementLifestylePreset === preset.id ? "is-selected" : ""}`}
                  type="button"
                  key={preset.id}
                  onClick={() => {
                    updateInput("retirementLifestylePreset", preset.id);
                    updateInput("retirementSpendingAnnual", monthlyToAnnual(preset.monthlyAmount));
                  }}
                >
                  <span>{preset.label}</span>
                  <strong>{formatCurrency(preset.monthlyAmount)} / month</strong>
                  <small>Today's SGD</small>
                </button>
              ))}
            </div>
            <div className="lifestyle-breakdown">
              <div>
                <p className="eyebrow">Lifestyle Preset</p>
                <h3>{selectedLifestylePreset?.label ?? "Custom"} spending target</h3>
                <p>
                  {selectedLifestylePreset?.note ?? "Use your own monthly number if the preset does not match the retirement lifestyle you have in mind."}
                </p>
              </div>
              {selectedLifestylePreset ? (
                <div className="lifestyle-bars" aria-label={`${selectedLifestylePreset.label} spending breakdown`}>
                  {selectedLifestylePreset.breakdown.map((item) => (
                    <div key={item.label}>
                      <span>{item.label}</span>
                      <i><b style={{ width: `${item.share}%` }} /></i>
                      <strong>{item.share}%</strong>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="field-grid">
              <NumberField
                label="Monthly Retirement Spending"
                helper="Today's SGD. The app projects it to retirement age using inflation."
                prefix="$"
                value={monthlyRetirementSpendingToday}
                onChange={(value) => {
                  updateInput("retirementLifestylePreset", "Custom");
                  updateInput("retirementSpendingAnnual", monthlyToAnnual(value));
                }}
              />
              <NumberField label="Inflation" suffix="%" step={0.1} value={inputs.retirementSpendingInflationRate} onChange={(value) => updateInput("retirementSpendingInflationRate", value)} />
            </div>
            <div className="reality-check" aria-label="Retirement spending preview">
              <div className="reality-check__copy">
                <p className="eyebrow">Retirement Reality Check</p>
                <h3>{formatCurrency(projectedMonthlyGoalAtRetirement)} per month at age {inputs.retirementAge}</h3>
                <p>
                  This uses today's spending and your inflation assumption to show the future monthly target.
                </p>
              </div>
              <div className="reality-check__metrics">
                <MetricCard label="Today's Monthly Spending" value={formatCurrency(monthlyRetirementSpendingToday)} note="Entered in today's dollars" tone="blue" />
                <MetricCard label="Projected At Retirement" value={formatCurrency(projectedMonthlyRetirementSpending)} note={`After ${yearsUntilRetirement} years of inflation`} tone="good" />
                <MetricCard
                  label="CPF LIFE Bridge"
                  value={cpfLifeBridgeYears > 0 ? `${cpfLifeBridgeYears} years` : "No bridge gap"}
                  note={cpfLifeBridgeYears > 0 ? `Retirement starts before CPF LIFE at age ${inputs.cpfLifeStartAge}` : "CPF LIFE starts by retirement age"}
                  tone={cpfLifeBridgeYears > 0 ? "warn" : "good"}
                />
              </div>
            </div>
          </Section>

          <Section number="3" title="What You Have Today" helper="Enter today's retirement assets, CPF balances, and CPF contributions if CPF LIFE is part of the plan. CPF MA is tracked, but not used for retirement drawdown.">
            <div className="field-grid">
              <NumberField label="Cash Savings" prefix="$" value={inputs.currentCashSavings} onChange={(value) => updateInput("currentCashSavings", value)} />
              <NumberField label="Investment Portfolio" prefix="$" value={inputs.currentInvestments} onChange={(value) => updateInput("currentInvestments", value)} />
            </div>
            <ToggleRow
              title="Include CPF Balances"
              description="Recommended for Singapore users. This also unlocks CPF contributions from income, CPF housing usage, and CPF medical premium assumptions."
              checked={inputs.includeCpf}
              onChange={(checked) => updateInput("includeCpf", checked)}
            />
            {inputs.includeCpf ? (
              <>
                <div className="field-grid">
                  <NumberField label="CPF OA" prefix="$" value={inputs.cpfOa} onChange={(value) => updateInput("cpfOa", value)} />
                  <NumberField label="CPF SA" prefix="$" value={inputs.cpfSa} onChange={(value) => updateInput("cpfSa", value)} />
                  <MedisaveBalanceQuestion currentAge={inputs.currentAge} value={inputs.cpfMa} onChange={(value) => updateInput("cpfMa", value)} />
                  <NumberField label="CPF RA" helper="Leave as 0 if you are below 55 and RA has not formed." prefix="$" value={inputs.cpfRa} onChange={(value) => updateInput("cpfRa", value)} />
                </div>
                <div className="field-grid">
                   <NumberField
                     label="CPF OA Used For Housing Monthly"
                     helper="Simple estimate for loan instalments paid from OA."
                    prefix="$"
                    value={inputs.cpfOaHousingMonthly}
                     onChange={(value) => updateInput("cpfOaHousingMonthly", value)}
                   />
                   <NumberField label="OA Housing Deductions End Age" helper="Expected age when OA-funded mortgage payments stop." value={inputs.cpfOaHousingEndAge} onChange={(value) => updateInput("cpfOaHousingEndAge", value)} />
                </div>
                <div className="divider" />
                <ToggleRow
                  title="Include CPF Contributions From Income"
                  description="Turn this on if you are employed or self-employed before retirement. This affects CPF balances and estimated CPF LIFE funding."
                  checked={inputs.cpfWorkStatus !== "Not contributing"}
                  onChange={(checked) => {
                    updateInput("cpfWorkStatus", checked ? "Employed" : "Not contributing");
                  }}
                />
                {inputs.cpfWorkStatus !== "Not contributing" ? (
                  <>
                    <div className="field-grid">
                      <SelectField<CpfWorkStatus>
                        label="Work Type"
                        value={inputs.cpfWorkStatus}
                        options={["Employed", "Self-employed", "Not contributing"]}
                        onChange={(value) => updateInput("cpfWorkStatus", value)}
                      />
                      {inputs.cpfWorkStatus === "Employed" ? <NumberField label="Gross Monthly Income" prefix="$" value={inputs.grossMonthlyIncome} onChange={(value) => updateInput("grossMonthlyIncome", value)} /> : null}
                      <SelectField<CpfResidencyStatus>
                        label="CPF Residency"
                        value={inputs.cpfResidency}
                        options={["Singapore Citizen", "Permanent Resident"]}
                        onChange={(value) => updateInput("cpfResidency", value)}
                      />
                      <NumberField label="Income Growth" suffix="%" step={0.1} value={inputs.incomeGrowthRate} onChange={(value) => updateInput("incomeGrowthRate", value)} />
                    </div>
                    {inputs.cpfResidency === "Permanent Resident" && inputs.cpfWorkStatus === "Employed" ? (
                      <div className="field-grid">
                        <SelectField<CpfPrYear>
                          label="PR CPF Year"
                          value={inputs.cpfPrYear}
                          options={["First Year", "Second Year", "Third Year Or Later"]}
                          onChange={(value) => updateInput("cpfPrYear", value)}
                        />
                        <SelectField<CpfPrRateType>
                          label="PR Contribution Basis"
                          value={inputs.cpfPrRateType}
                          options={["Graduated Employer And Employee", "Full Employer And Graduated Employee", "Full Employer And Employee"]}
                          onChange={(value) => updateInput("cpfPrRateType", value)}
                        />
                      </div>
                    ) : null}
                    {inputs.cpfWorkStatus === "Self-employed" ? (
                      <div className="field-grid">
                        <NumberField label="Annual Net Trade Income" helper="Use NTI assessed by IRAS. Mandatory MediSave is based on age and annual NTI." prefix="$" value={inputs.selfEmployedNetTradeIncomeAnnual} onChange={(value) => updateInput("selfEmployedNetTradeIncomeAnnual", value)} />
                        <NumberField label="Optional Annual CPF Top-up" helper="Voluntary top-up to all three CPF accounts, capped by the remaining $37,740 CPF Annual Limit." prefix="$" value={inputs.selfEmployedVoluntaryCpfAnnual} onChange={(value) => updateInput("selfEmployedVoluntaryCpfAnnual", value)} />
                        <NumberField label="Annual MediSave Override" helper="Optional. Leave at 0 to use the official age and NTI-based estimate." prefix="$" value={inputs.selfEmployedAnnualMedisaveOverride} onChange={(value) => updateInput("selfEmployedAnnualMedisaveOverride", value)} />
                      </div>
                    ) : null}
                    <div className="mini-metrics">
                      <MetricCard label="Annual Income" value={formatCurrency(inputs.grossMonthlyIncome * 12)} note="Before CPF contribution" tone="blue" />
                       <MetricCard label="Your CPF Portion" value={formatCurrency(cpfPreview.employee)} note={inputs.cpfWorkStatus === "Self-employed" ? "Mandatory MediSave plus optional top-up" : "Employee contribution"} />
                      <MetricCard label="Employer CPF" value={formatCurrency(cpfPreview.employer)} note={inputs.cpfWorkStatus === "Self-employed" ? "Not applicable" : "Estimated employer portion"} />
                    </div>
                  </>
                ) : (
                  <p className="helper-note">No active-income CPF will be added. Existing CPF balances and CPF LIFE can still be projected below.</p>
                )}
                <CpfPlanningPreview housing inputs={inputs} />
                <CpfExtrasQuiz value={inputs} onChange={(patch) => setInputs((current) => ({ ...current, ...patch }))} />
              </>
            ) : null}
          </Section>

          <Section number="4" title="Building Towards Tomorrow" helper="Use monthly amounts. The app annualises them and stops them from your retirement age.">
            <div className="field-grid">
              <NumberField label="Monthly Cash Savings" prefix="$" value={inputs.cashSavingsContribution} onChange={(value) => updateInput("cashSavingsContribution", value)} />
              <NumberField label="Monthly Investment Amount" prefix="$" value={inputs.investmentContribution} onChange={(value) => updateInput("investmentContribution", value)} />
              <NumberField label="Yearly Increase" helper="Optional annual increase to your monthly saving amounts." suffix="%" step={0.1} value={inputs.annualContributionIncreaseRate} onChange={(value) => updateInput("annualContributionIncreaseRate", value)} />
              <NumberField label="Cash Savings Rate" suffix="%" step={0.1} value={inputs.cashInterestRate} onChange={(value) => updateInput("cashInterestRate", value)} />
              <NumberField label="Investment Return Before Retirement" suffix="%" step={0.1} value={inputs.preRetirementInvestmentReturnRate} onChange={(value) => updateInput("preRetirementInvestmentReturnRate", value)} />
            </div>
          </Section>

          <Section number="5" title="CPF LIFE Planning" helper="CPF LIFE begins at the selected start age. If you retire before 65, the app shows the gap before CPF LIFE starts.">
            {inputs.includeCpf ? (
              <>
                <div className="mini-metrics">
                  <MetricCard label="CPF OA At 55" value={formatCurrency(projection.summary.projectedCpfOaAt55)} note="Remaining OA after housing and RA transfer" tone="blue" />
                  <MetricCard label="CPF RA At 55" value={formatCurrency(projection.summary.projectedCpfRaAt55)} note="Amount supporting CPF LIFE payouts" tone="good" />
                  <MetricCard label="CPF MA At 55" value={formatCurrency(projection.summary.projectedCpfMaAt55)} note="Healthcare account; not used for retirement drawdown" tone="blue" />
                  <MetricCard label="Selected Target" value={formatCurrency(projection.summary.cpfRetirementSumAt55)} note={`${inputs.cpfRetirementSum} retirement sum`} tone="blue" />
                  <MetricCard label="CPF LIFE / Month" value={formatCurrency(projection.summary.cpfLifeMonthlyAtStart)} note={`Starts at age ${inputs.cpfLifeStartAge}`} tone="good" />
                </div>
                <div className="cpf-outlook">
                  <div>
                    <span>BRS</span>
                    <strong>{formatCurrency(projection.summary.cpfBasicRetirementSumAt55)}</strong>
                  </div>
                  <div>
                    <span>FRS</span>
                    <strong>{formatCurrency(projection.summary.cpfFullRetirementSumAt55)}</strong>
                  </div>
                  <div>
                    <span>ERS</span>
                    <strong>{formatCurrency(projection.summary.cpfEnhancedRetirementSumAt55)}</strong>
                  </div>
                  <div className={projection.summary.cpfRetirementSumShortfallAt55 > 0 ? "is-short" : "is-excess"}>
                    <span>{projection.summary.cpfRetirementSumShortfallAt55 > 0 ? "Target Shortfall" : "Excess Over FRS"}</span>
                    <strong>
                      {formatCurrency(
                        projection.summary.cpfRetirementSumShortfallAt55 > 0
                          ? projection.summary.cpfRetirementSumShortfallAt55
                          : projection.summary.cpfRetirementSumExcessAt55
                      )}
                    </strong>
                  </div>
                </div>
                <article className="cpf-readiness-card">
                  <div>
                    <p className="eyebrow">CPF Readiness Result</p>
                    <h3>{projection.summary.cpfRetirementSumTierAt55}</h3>
                    <p>
                      At age 55, CPF RA is formed using SA first, then OA. This estimate shows how much more OA
                      could still be transferred to RA, and the remaining CPF amount that may be available outside
                      the selected RA target.
                    </p>
                  </div>
                  <div className="cpf-readiness-card__metrics">
                    <MetricCard
                      label="OA Transfer Room"
                      value={formatCurrency(projection.summary.availableOaTransferToRaAt55)}
                      note="Estimated room up to ERS"
                      tone="blue"
                    />
                    <MetricCard
                      label="Estimated CPF Withdrawable"
                      value={formatCurrency(projection.summary.estimatedCpfWithdrawableAt55)}
                      note="Approximation; CPF withdrawal rules depend on eligibility and property pledge"
                      tone="good"
                    />
                  </div>
                </article>
                <div className="field-grid">
                  <NumberField label="CPF LIFE Start Age" value={inputs.cpfLifeStartAge} onChange={(value) => updateInput("cpfLifeStartAge", value)} />
                  <NumberField
                    label="OA To RA Transfer At 55"
                    helper="Optional. Models moving available OA into RA to increase CPF LIFE payouts, capped by ERS."
                    prefix="$"
                    value={inputs.cpfOaToRaTransferAt55}
                    onChange={(value) => updateInput("cpfOaToRaTransferAt55", value)}
                  />
                  <SelectField<RetirementSumChoice>
                    label="Retirement Sum"
                    value={inputs.cpfRetirementSum}
                    options={["Basic", "Full", "Enhanced"]}
                    labels={{ Basic: "Basic Retirement Sum", Full: "Full Retirement Sum", Enhanced: "Enhanced Retirement Sum" }}
                    onChange={(value) => updateInput("cpfRetirementSum", value)}
                  />
                  <SelectField<CpfLifePlan>
                    label="CPF LIFE Plan"
                    value={inputs.cpfLifePlan}
                    options={["Standard", "Basic", "Escalating"]}
                    onChange={(value) => updateInput("cpfLifePlan", value)}
                  />
                  <NumberField label="Official Monthly Payout Override" helper="Optional. Enter CPF estimator result if known." prefix="$" value={inputs.cpfLifeMonthlyOverride} onChange={(value) => updateInput("cpfLifeMonthlyOverride", value)} />
                </div>
              </>
            ) : (
              <p className="helper-note">Turn on CPF balances in step 3 to project CPF LIFE.</p>
            )}
          </Section>

          <Section number="6" title="Other Retirement Income" helper="Add plan payouts, annuities, and portfolio-income assumptions that support retirement spending.">
            <div className="optional-planning-panel">
              <ToggleRow
                title="Include One-Time Financial Events"
                description="Optional inflows or outflows such as an inheritance, property sale, wedding, or major purchase. Events occur once at the selected age."
                checked={inputs.includeOneTimeEvents}
                onChange={(checked) => updateInput("includeOneTimeEvents", checked)}
              />
              {inputs.includeOneTimeEvents ? (
                <div className="custom-income-panel">
                  <div className="custom-income-panel__header">
                    <div>
                      <h3>One-Time Financial Events</h3>
                      <p>Use positive amounts. Choose whether each event adds to or takes away from available cash.</p>
                    </div>
                    <button className="secondary-action" type="button" onClick={addOneTimeEvent}>
                      <Plus size={18} /> Add Event
                    </button>
                  </div>
                  {inputs.oneTimeEvents.length === 0 ? (
                    <div className="empty-state"><strong>No one-time events added.</strong><span>Add an event only when it is relevant to the plan.</span></div>
                  ) : (
                    <div className="custom-income-list">
                      {inputs.oneTimeEvents.map((event, index) => (
                        <article className="custom-income-card" key={event.id}>
                          <div className="custom-income-card__top">
                            <strong>Event {index + 1}</strong>
                            <button className="icon-action danger" type="button" aria-label={`Remove event ${index + 1}`} onClick={() => removeOneTimeEvent(event.id)}><Trash2 size={17} /></button>
                          </div>
                          <div className="field-grid">
                            <TextField label="Event Name" placeholder="e.g. Property sale or inheritance" value={event.label} onChange={(value) => updateOneTimeEvent(event.id, { label: value })} />
                            <NumberField label="Event Age" value={event.age} onChange={(value) => updateOneTimeEvent(event.id, { age: value })} />
                            <NumberField label="Amount" helper="Future nominal amount applied once at the selected age." prefix="$" value={event.amount} onChange={(value) => updateOneTimeEvent(event.id, { amount: value })} />
                            <SelectField<OneTimeEventDirection> label="Cash Flow Direction" value={event.direction} options={["inflow", "outflow"]} labels={{ inflow: "Adds to cash", outflow: "Uses cash" }} onChange={(value) => updateOneTimeEvent(event.id, { direction: value })} />
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              <SrsPlanner inputs={inputs} onChange={patch => setInputs(current => ({ ...current, ...patch }))} />
            </div>
            <details className="assumption-details">
              <summary>Fine tune retirement income assumptions</summary>
              <div className="field-grid">
                <NumberField label="Investment Growth During Retirement" suffix="%" step={0.1} value={inputs.retirementReturnRate} onChange={(value) => updateInput("retirementReturnRate", value)} />
                <NumberField label="Passive Income Yield" helper="Dividends, coupons, or portfolio income." suffix="%" step={0.1} value={inputs.passiveIncomeYieldRate} onChange={(value) => updateInput("passiveIncomeYieldRate", value)} />
                <SelectField<RetirementIncomeMethod>
                  label="Drawdown Style"
                  value={inputs.retirementIncomeMethod}
                  options={["passive", "drawdown", "fixed", "dynamic"]}
                  labels={{ passive: "Dividend income first", drawdown: "Capital growth and drawdown", fixed: "Fixed annual withdrawal", dynamic: "Percentage withdrawal" }}
                  onChange={(value) => updateInput("retirementIncomeMethod", value)}
                />
                {inputs.retirementIncomeMethod === "fixed" ? (
                  <NumberField label="Fixed Annual Withdrawal" prefix="$" value={inputs.fixedWithdrawalAnnual} onChange={(value) => updateInput("fixedWithdrawalAnnual", value)} />
                ) : null}
                {inputs.retirementIncomeMethod === "dynamic" ? (
                  <NumberField label="Withdrawal Rate" suffix="%" step={0.1} value={inputs.dynamicWithdrawalRate} onChange={(value) => updateInput("dynamicWithdrawalRate", value)} />
                ) : null}
              </div>
            </details>
            <div className="custom-income-panel">
              <div className="custom-income-panel__header">
                <div>
                  <h3>Other Retirement Income</h3>
                  <p>
                    Add annuity, endowment, retirement-plan, or guaranteed payout streams. These payouts reduce
                    the drawdown needed from cash, investments, CPF OA, and CPF SA.
                  </p>
                </div>
                <button className="secondary-action" type="button" onClick={addCustomIncomeStream}>
                  <Plus size={18} />
                  Add Income Stream
                </button>
              </div>
              {inputs.customIncomeStreams.length === 0 ? (
                <div className="empty-state">
                  <strong>No extra income streams added.</strong>
                  <span>Skip this if CPF LIFE and portfolio income are the only retirement income sources.</span>
                </div>
              ) : (
                <div className="custom-income-list">
                  {inputs.customIncomeStreams.map((stream, index) => (
                    <article className="custom-income-card" key={stream.id}>
                      <div className="custom-income-card__top">
                        <strong>Income Stream {index + 1}</strong>
                        <button
                          className="icon-action danger"
                          type="button"
                          aria-label={`Remove ${stream.label || `Income Stream ${index + 1}`}`}
                          onClick={() => removeCustomIncomeStream(stream.id)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                      <div className="field-grid">
                        <TextField
                          label="Name"
                          placeholder="e.g. Annuity payout"
                          value={stream.label}
                          onChange={(value) => updateCustomIncomeStream(stream.id, { label: value })}
                        />
                        <NumberField
                          label="Payout Amount"
                          helper={stream.frequency === "monthly" ? "Monthly payout amount." : "Annual payout amount."}
                          prefix="$"
                          value={stream.amount}
                          onChange={(value) => updateCustomIncomeStream(stream.id, { amount: value })}
                        />
                        <NumberField
                          label="Start Age"
                          value={stream.startAge}
                          onChange={(value) => updateCustomIncomeStream(stream.id, { startAge: value })}
                        />
                        <NumberField
                          label="End Age"
                          value={stream.endAge}
                          onChange={(value) => updateCustomIncomeStream(stream.id, { endAge: value })}
                        />
                        <SelectField<CustomIncomeFrequency>
                          label="Payout Frequency"
                          value={stream.frequency}
                          options={["monthly", "yearly"]}
                          labels={{ monthly: "Monthly", yearly: "Annually" }}
                          onChange={(value) => updateCustomIncomeStream(stream.id, { frequency: value })}
                        />
                        <SelectField<CustomIncomeGrowthMode>
                          label="Payout Type"
                          value={stream.growthMode}
                          options={["fixed", "increasing"]}
                          labels={{ fixed: "Fixed amount", increasing: "Increases yearly" }}
                          onChange={(value) => updateCustomIncomeStream(stream.id, { growthMode: value })}
                        />
                        {stream.growthMode === "increasing" ? (
                          <NumberField
                            label="Annual Increase"
                            helper="Compounds yearly after the start age."
                            suffix="%"
                            step={0.1}
                            value={stream.annualIncreaseRate}
                            onChange={(value) => updateCustomIncomeStream(stream.id, { annualIncreaseRate: value })}
                          />
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </Section>
        </div>

      </div>

      <div className="edit-mode-footer">
        <button className="primary-action" type="button" onClick={showResults}><BadgeCheck size={18} /> View updated result</button>
      </div>
      </> : null}

      {(appMode === "results" || appMode === "edit") && <ResultNavigation actions={appMode === "results" && <ExcelDownload inputs={inputs} projection={projection} />} />}
      {appMode === "results" ? <section className="results-section" id="results">
        <div className="results-header">
          <ReadinessScore percent={projection.summary.readinessPercent} funded={projection.summary.status === "ready"} incomplete={Boolean(onboardingAnswers?.unknownBalances?.length)} />
          <div>
            <p className="eyebrow">{onboardingAnswers?.preferredName ? `${onboardingAnswers.preferredName}, your initial picture` : "Your initial retirement picture"}</p>
            <h2>{onboardingAnswers?.unknownBalances?.length ? "Your estimate is missing some balances" : resultHeadline}</h2>
            <p>
              Based on the assumptions entered, the model funds {formatCurrency(projection.summary.totalFundedRetirementNeed)} of an estimated {formatCurrency(projection.summary.totalRetirementNeed)} retirement spending need.
            </p>
            <p className="result-subline">
              Monthly lifestyle target: <strong>{formatCurrency(monthlyRetirementSpendingToday)} today</strong> · <strong>{formatCurrency(projectedMonthlyRetirementSpending)} at age {inputs.retirementAge}</strong>
            </p>
            <button className="results-edit-action" type="button" onClick={() => { setAppMode("edit"); window.scrollTo({ top: 0, behavior: "smooth" }); }}><Pencil size={17} /> Edit assumptions</button>
          </div>
        </div>

        {onboardingAnswers?.unknownBalances?.length ? <p className="education-callout" role="status">Incomplete estimate: {onboardingAnswers.unknownBalances.join(", ")} balances were not entered and are excluded. Add these in Edit assumptions before relying on the result.</p> : null}

        <RetirementComparison plan={roomPlan} incomplete={Boolean(onboardingAnswers?.unknownBalances?.length)}
          onApply={scenario => { if ("individual" in scenario) setInputs(scenario.individual); }} />
        {planningRates(true)}
        <button className="secondary-action" type="button" onClick={() => openShortfall("from-results")}>Plan my monthly contributions</button>
        <div className="chart-grid">
          <article className="chart-card">
            <div className="chart-card__header">
              <div>
                <h3>Retirement Wealth By Age</h3>
                <p>Breaks total retirement wealth into cash, investments, CPF OA, CPF SA before age 55, CPF RA/LIFE reserve after age 55, and CPF MA. MA is tracked, but not used for retirement drawdown.</p>
              </div>
            </div>
            <ChartLegend
              items={[
                { label: "Cash", className: "dot-cash" },
                { label: "Investments", className: "dot-investments" },
                { label: "CPF OA", className: "dot-cpf-oa" },
                { label: "CPF SA", className: "dot-cpf-sa" },
                { label: "CPF RA / LIFE", className: "dot-cpf-ra" },
                { label: "CPF MA", className: "dot-cpf-ma" },
                { label: "SRS", className: "dot-custom-income" }
              ]}
            />
            <div className="chart-frame">
              <div className="chart-frame__inner">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartRows} margin={{ top: 12, right: 20, left: 4, bottom: 8 }}>
                    <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="age" tick={{ fill: "var(--chart-axis-text)" }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fill: "var(--chart-axis-text)" }} tickFormatter={(value) => formatCurrency(Number(value), { compact: true })} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Area dataKey="cash" name="Cash Savings" type="monotone" stackId="wealth" stroke="var(--chart-cash)" fill="var(--chart-cash)" fillOpacity={0.62} />
                    <Area dataKey="investments" name="Investments" type="monotone" stackId="wealth" stroke="var(--chart-investments)" fill="var(--chart-investments)" fillOpacity={0.62} />
                    <Area dataKey="cpfOa" name="CPF OA" type="monotone" stackId="wealth" stroke="var(--chart-cpf-oa)" fill="var(--chart-cpf-oa)" fillOpacity={0.62} />
                    <Area dataKey="cpfSa" name="CPF SA" type="monotone" stackId="wealth" stroke="var(--chart-cpf-sa)" fill="var(--chart-cpf-sa)" fillOpacity={0.62} />
                    <Area dataKey="cpfRa" name="CPF RA / LIFE Reserve" type="monotone" stackId="wealth" stroke="var(--chart-cpf-ra)" fill="var(--chart-cpf-ra)" fillOpacity={0.62} />
                    <Area dataKey="cpfMa" name="CPF MA" type="monotone" stackId="wealth" stroke="var(--chart-cpf-ma)" fill="var(--chart-cpf-ma)" fillOpacity={0.62} />
                    <Area dataKey="srs" name="SRS" type="monotone" stackId="wealth" stroke="var(--chart-custom-income)" fill="var(--chart-custom-income)" fillOpacity={0.62} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </article>

          <article className="chart-card funding-chart-card">
            <div className="chart-card__header">
              <div>
                <h3>How Your Retirement Spending Is Funded</h3>
                <p>Each annual bar equals that year's spending need. Its colours show the income and assets used to meet it.</p>
              </div>
              <div className="funding-view-toggle" role="group" aria-label="Display values">
                <button type="button" className={fundingValueMode === "future" ? "is-selected" : ""} aria-pressed={fundingValueMode === "future"} onClick={() => setFundingValueMode("future")}>Future dollars</button>
                <button type="button" className={fundingValueMode === "today" ? "is-selected" : ""} aria-pressed={fundingValueMode === "today"} onClick={() => setFundingValueMode("today")}>Today's dollars</button>
              </div>
            </div>
            <details className="funding-key"><summary>Funding colour key</summary><ChartLegend
              items={[
                { label: "CPF LIFE", className: "dot-primary" },
                { label: "Dividends", className: "dot-success" },
                { label: "Custom Income", className: "dot-custom-income" },
                { label: "SRS After Tax", className: "dot-srs" },
                { label: "Other Income After Tax", className: "dot-warning" },
                { label: "Cash Drawdown", className: "dot-cash" },
                { label: "Investment Drawdown", className: "dot-investments" },
                { label: "CPF Drawdown", className: "dot-cpf-oa" },
                { label: "Unfunded", className: "dot-error" }
              ]}
            /></details>
            <p className="chart-context-note">{fundingValueMode === "future" ? "Projected annual amounts at each future age." : "Annual amounts converted back to today's purchasing power."} Tap a bar or choose an age below for the exact breakdown.</p>
            <div className="chart-frame funding-chart-frame">
              <div className="chart-frame__inner funding-chart-frame__inner">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={fundingRows}
                    margin={{ top: 12, right: 20, left: 4, bottom: 8 }}
                    onClick={(state: any) => {
                      const age = Number(state?.activeLabel);
                      if (Number.isFinite(age)) setSelectedFundingAge(age);
                    }}
                  >
                    <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="age" tick={{ fill: "var(--chart-axis-text)" }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fill: "var(--chart-axis-text)" }} tickFormatter={(value) => formatCurrency(Number(value), { compact: true })} tickLine={false} axisLine={false} />
                    <Tooltip content={<FundingChartTooltip />} />
                    <Bar dataKey="cpfLife" name="CPF LIFE Income" stackId="funding" fill="var(--chart-primary)" />
                    <Bar dataKey="dividends" name="Dividends / Passive Income" stackId="funding" fill="var(--chart-success)" />
                    <Bar dataKey="customIncome" name="Custom Income" stackId="funding" fill="var(--chart-custom-income)" />
                    <Bar dataKey="taxableIncome" name="Other Income After Tax" stackId="funding" fill="var(--chart-warning)" />
                    <Bar dataKey="srs" name="SRS After Tax Used For Spending" stackId="funding" fill="var(--chart-srs)" />
                    <Bar dataKey="cash" name="Cash Drawdown" stackId="funding" fill="var(--chart-cash)" />
                    <Bar dataKey="investments" name="Investment Drawdown" stackId="funding" fill="var(--chart-investments)" />
                    <Bar dataKey="cpf" name="CPF OA/SA Drawdown" stackId="funding" fill="var(--chart-cpf-oa)" />
                    <Bar dataKey="shortfall" name="Unfunded Spending" stackId="funding" fill="var(--chart-error)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {selectedFundingRow ? (
              <section className="selected-funding" aria-labelledby="selected-funding-title">
                <div className="selected-funding__header">
                  <div>
                    <span>Selected retirement year</span>
                    <h4 id="selected-funding-title">Age {selectedFundingRow.age}: {formatCurrency(selectedFundingRow.spending)} needed</h4>
                  </div>
                  <label>
                    <span>Choose age</span>
                    <select value={selectedFundingRow.age} onChange={(event) => setSelectedFundingAge(Number(event.target.value))}>
                      {fundingRows.map((row) => <option value={row.age} key={row.age}>Age {row.age}</option>)}
                    </select>
                  </label>
                </div>
                <div className="selected-funding__waterfall">
                  {[
                    { label: "CPF LIFE", value: selectedFundingRow.cpfLife, className: "funding-cpf-life" },
                    { label: "Dividends", value: selectedFundingRow.dividends, className: "funding-dividends" },
                    { label: "Custom income", value: selectedFundingRow.customIncome, className: "funding-custom" },
                    { label: "SRS", value: selectedFundingRow.srs, className: "funding-srs" },
                    { label: "Other income after tax", value: selectedFundingRow.taxableIncome, className: "funding-other" },
                    { label: "Cash used", value: selectedFundingRow.cash, className: "funding-cash" },
                    { label: "Investments sold", value: selectedFundingRow.investments, className: "funding-investments" },
                    { label: "CPF OA/SA used", value: selectedFundingRow.cpf, className: "funding-cpf" },
                    { label: "Unfunded", value: selectedFundingRow.shortfall, className: "funding-shortfall" }
                  ].filter((item) => item.value > 0).sort((a, b) => b.value - a.value).map((item) => (
                    <div className={`selected-funding__item ${item.className}`} key={item.label}>
                      <i aria-hidden="true" />
                      <span>{item.label}</span>
                      <strong>{formatCurrency(item.value)}</strong>
                    </div>
                  ))}
                </div>
                <p className="selected-funding__note">
                  {selectedFundingRow.srsGross > 0 ? `SRS withdrawn: ${formatCurrency(selectedFundingRow.srsGross)} gross, less ${formatCurrency(selectedFundingRow.srsTax)} incremental tax = ${formatCurrency(selectedFundingRow.srsNet)} net. ` : ""}
                  {selectedFundingRow.totalIncomeTax > 0 ? `Total estimated income tax reserved this year: ${formatCurrency(selectedFundingRow.totalIncomeTax)}. ` : ""}
                  {selectedFundingRow.oneTimeOutflow > 0 ? `Includes ${formatCurrency(selectedFundingRow.oneTimeOutflow)} of one-time outflows. ` : ""}
                  {selectedFundingRow.surplusIncome > 0 ? `${formatCurrency(selectedFundingRow.surplusIncome)} of income above this year's need is retained in cash.` : selectedFundingRow.shortfall > 0 ? `${formatCurrency(selectedFundingRow.shortfall)} remains unfunded after all available sources are used.` : "The full spending need is funded in this year."}
                </p>
              </section>
            ) : null}
          </article>
        </div>

        <div className="metric-grid">
          <MetricCard label="Estimated need funded" value={formatPercent(projection.summary.readinessPercent)} note="Across the full projection period" tone={projection.summary.status === "ready" ? "good" : "warn"} />
          <MetricCard label="Projected funding lasts" value={projection.summary.status === "ready" ? `Through age ${inputs.endAge}` : `To about age ${projection.summary.runwayAge}`} note={projection.summary.status === "ready" ? "No unfunded year in this scenario" : "First shortfall may follow"} tone={projection.summary.status === "ready" ? "good" : "warn"} />
          <MetricCard label="Funds at retirement" value={formatCurrency(retirementRow?.openingBalance ?? 0)} note={`At age ${inputs.retirementAge}`} tone="blue" />
          <MetricCard label="Peak Wealth" value={formatCurrency(projection.summary.peakBalance)} note={`At age ${projection.summary.peakBalanceAge}`} />
        </div>

        {projection.summary.status === "ready" ? <SpendingRoom plan={roomPlan} incomplete={Boolean(onboardingAnswers?.unknownBalances?.length)}/> :
        <section className="gap-card" aria-labelledby="gap-card-title">
          <div className="gap-card__copy">
            <p className="eyebrow">Explore the model</p>
            <h3 id="gap-card-title">See what could change the picture.</h3>
            <p>
              If there is a projected gap, these figures show three mathematical sensitivities. They are not recommendations—use Edit assumptions to explore the trade-offs yourself.
            </p>
          </div>
          <div className="gap-options">
            <GapOptionCard
              label="Additional Monthly Cash"
              value={formatCurrency(projection.summary.extraMonthlyCashSavingsRequired)}
              note={`Assumes ${formatPercent(inputs.cashInterestRate)} cash savings rate`}
              tone="blue"
            />
            <GapOptionCard
              label="Additional Monthly Investing"
              value={formatCurrency(projection.summary.extraMonthlyInvestmentRequired)}
              note={`Assumes ${formatPercent(inputs.preRetirementInvestmentReturnRate)} return before retirement`}
              tone="good"
            />
            <GapOptionCard
              label="Monthly Spending Difference"
              value={formatCurrency(projection.summary.monthlySpendingReductionRequired)}
              note="Today's monthly spending reduction, inflated by the app over time"
              tone="warn"
            />
          </div>
        </section>}

        <details className="result-disclosure"><summary>What stands out</summary>
        <section className="insights-card" aria-labelledby="insights-title">
          <div className="insights-card__header">
            <div><p className="eyebrow">What stands out</p><h3 id="insights-title">Insights from the assumptions you entered</h3></div>
            <Sparkles size={24} />
          </div>
          <div className="insights-grid">
            {resultInsights.map((insight) => (
              <article className={`insight-item insight-item--${insight.tone}`} key={insight.title}>
                <strong>{insight.title}</strong>
                <p>{insight.body}</p>
              </article>
            ))}
          </div>
        </section>
        </details>

        <details className="result-disclosure"><summary>Other assumptions in this result</summary>
        <section className="scenario-details-card" aria-labelledby="individual-scenario-details-title">
          <div><p className="eyebrow">Additional assumptions</p><h2 id="individual-scenario-details-title">What else this result is counting</h2><p>Each item below maps directly to the year-by-year projection. Switch uncertain assumptions off and compare the result before relying on them.</p></div>
          <div className="scenario-detail-grid">
            {inputs.includeSrs ? <article><span>SRS</span><strong>{formatCurrency(inputs.srsAnnualContribution)}/year</strong><small>{inputs.srsReturnRate}% assumed return. {inputs.srsWithdrawalStrategy === "Tax Aware" ? "Smooth taxable income" : "Fixed initial tenth"} from age {inputs.srsFirstWithdrawalAge}.</small></article> : null}
            {(inputs.otherTaxableIncome?.annualAmount ?? 0) > 0 ? <article><span>Taxable retirement income</span><strong>{formatCurrency(inputs.otherTaxableIncome!.annualAmount)}/year today</strong><small>Income tax is reserved before funding spending.</small></article> : null}
            <article><span>One-time event</span><strong>{inputs.includeOneTimeEvents ? inputs.oneTimeEvents[0]?.label ?? "Included" : "Not included"}</strong><small>{inputs.includeOneTimeEvents && inputs.oneTimeEvents[0] ? `${formatCurrency(inputs.oneTimeEvents[0].amount)} ${inputs.oneTimeEvents[0].direction} at age ${inputs.oneTimeEvents[0].age}${inputs.oneTimeEvents[0].certainty === "possible" ? " · Possible" : ""}` : "No event changes this result"}</small></article>
            <article><span>Other retirement income</span><strong>{inputs.customIncomeStreams[0]?.label ?? "Not included"}</strong><small>{inputs.customIncomeStreams[0] ? `${formatCurrency(inputs.customIncomeStreams[0].amount)}/${inputs.customIncomeStreams[0].frequency === "monthly" ? "month" : "year"} from age ${inputs.customIncomeStreams[0].startAge} to ${inputs.customIncomeStreams[0].endAge}` : "CPF LIFE, SRS and portfolio income remain separately displayed"}</small></article>
            <article><span>Core assumptions</span><strong>{formatPercent(inputs.retirementSpendingInflationRate)} inflation · {formatPercent(inputs.preRetirementInvestmentReturnRate)} investment return</strong><small>Projection ends at age {inputs.endAge}; retirement investment return is {formatPercent(inputs.retirementReturnRate)}</small></article>
          </div>
        </section>
        </details>



        <details className="result-disclosure"><summary>How the calculation works</summary>
        <section className="math-card">
          <div className="math-card__intro">
            <Calculator size={24} />
            <div>
              <h3>How The Result Is Calculated</h3>
              <p>Spending begins at retirement age. CPF LIFE begins only from the CPF LIFE start age, so retiring before 65 naturally creates a bridge period funded by cash, investments, CPF SA, and CPF OA where available.</p>
              <p>When CPF LIFE starts, the RA amount committed to CPF LIFE is shown as a CPF LIFE reserve for transparency. It is not double-counted as ordinary retirement wealth, and CPF LIFE payouts continue for life even if the modeled reserve runs down.</p>
            </div>
          </div>
          <div className="math-grid">
            <span>Funds At Retirement</span>
            <strong>{formatCurrency(retirementRow?.openingBalance ?? 0)}</strong>
            <span>Total Retirement Spending Need</span>
            <strong>{formatCurrency(projection.summary.totalRetirementNeed)}</strong>
            <span>Total CPF LIFE Income</span>
            <strong>{formatCurrency(projection.summary.totalCpfLifeIncome)}</strong>
            <span>Total Passive Income</span>
            <strong>{formatCurrency(projection.summary.totalPassiveIncome)}</strong>
            <span>Total Custom Income</span>
            <strong>{formatCurrency(projection.summary.totalCustomIncome)}</strong>
            <span>Total Healthcare Add-On</span>
            <strong>{formatCurrency(projection.summary.totalHealthcareCosts)}</strong>
            <span>Total Drawdown Used</span>
            <strong>{formatCurrency(projection.summary.totalWithdrawn)}</strong>
            <span>Total CPF SA/OA Drawdown</span>
            <strong>{formatCurrency(projection.summary.totalCpfDrawdown)}</strong>
            <span>Estimated OA Transfer Room At 55</span>
            <strong>{formatCurrency(projection.summary.availableOaTransferToRaAt55)}</strong>
            <span>Estimated CPF Withdrawable At 55</span>
            <strong>{formatCurrency(projection.summary.estimatedCpfWithdrawableAt55)}</strong>
          </div>
        </section>
        </details>

        <section className="table-card">
          <div className="chart-card__header">
            <div>
              <h3>Year-By-Year Detail</h3>
              <p>Hidden by default so the main answer stays easy to read.</p>
            </div>
            <button className="secondary-action" type="button" onClick={() => setShowTable((current) => !current)}>
              {showTable ? "Hide Table" : `View ${formatNumber(projection.rows.length)} Rows`}
            </button>
          </div>
          {showTable ? <ResponsiveYearTable rows={projection.rows} /> : null}
        </section>
      </section> : null}

      <footer>
        <ShieldCheck size={18} />
        <span>This educational projection uses assumptions and estimates. It does not recommend financial products. Confirm personalised CPF LIFE payouts with CPF Board's official estimator.</span>
      </footer>
    </main></>
  );
}
