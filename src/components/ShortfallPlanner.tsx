import { useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, CalendarDays, Coins, Home, Wallet } from "lucide-react";
import type { RetirementInputs } from "../types";
import { formatCurrency } from "../utils/formatters";
import { quickPlannerInputs } from "../utils/quickPlanner";
import { HelpTip } from "./HelpTip";
import { MixPreview } from "./ContributionSimulator";
import { retirementQuestions, type RetirementQuestion } from "../utils/retirementQuestions";

function Balance({ name, initial }: { name: string; initial?: number }) {
  const [none, setNone] = useState(false);
  return <div className="planner-balance">
    <label>{name} (SGD)<input name={name} type="number" min="0" max="100000000" step="any" inputMode="decimal"
      required={!none} disabled={none} defaultValue={initial} placeholder="Enter amount" /></label>
    <label><input name={`${name}-zero`} type="checkbox" checked={none} onChange={event => setNone(event.target.checked)} /> Use $0 for this estimate</label>
  </div>;
}

export function ShortfallPlanner({ seed, missing, onBack, themeControl }: {
  seed?: RetirementInputs; missing: string[]; onBack: () => void; themeControl: React.ReactNode;
}) {
  const title = useId();
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [age, setAge] = useState(seed?.currentAge ?? 30);
  const [retirementAge, setRetirementAge] = useState(seed?.retirementAge ?? 65);
  const [spending, setSpending] = useState(seed ? seed.retirementSpendingAnnual / 12 : 3500);
  const [question, setQuestion] = useState<RetirementQuestion>("contribution");
  const [monthly, setMonthly] = useState<string>(() => String(seed ? seed.cashSavingsContribution + seed.investmentContribution : 1000));
  const [includePayout, setIncludePayout] = useState(Boolean(seed?.includeCpf && seed.cpfLifeMonthlyOverride > 0));
  const [estimate, setEstimate] = useState<RetirementInputs | null>(null);
  const [error, setError] = useState("");
  const future = spending * 1.025 ** Math.max(0, retirementAge - age);

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    const number = (name: string) => Number(data.get(name));
    const endAge = number("end");
    const payoutAge = includePayout ? number("payout-age") : 65;
    const start = question === "age" ? age + 1 : retirementAge;
    if (start <= age || endAge <= start || (includePayout && payoutAge > endAge)) {
      setError(start <= age ? "Choose a retirement age after your current age."
        : endAge <= start ? "Leave at least one year between the retirement age tested and the planning end age."
          : "Choose a CPF LIFE start age within the planning period.");
      return;
    }
    setEstimate(quickPlannerInputs({ age, retirementAge: start, endAge, spending: question === "spending" ? 0 : spending, payoutAge,
      cash: number("Cash savings"), investments: number("Retirement investments"),
      payout: includePayout ? number("payout") : 0 }));
    requestAnimationFrame(() => resultHeading.current?.focus());
  }

  return <main className="app-shell app-shell--compact shortfall-workspace" data-home-screen aria-labelledby={title}>
    <section className="hero"><h1>RetirementReadiness</h1><div className="hero-actions">
      <button className="secondary-action" type="button" onClick={onBack}><Home size={18} /> {seed ? "Back to results" : "Home"}</button>
      {themeControl}
    </div></section>
    <div className="shortfall-layout">
      <header className="shortfall-workspace-header">
        <div className="shortfall-title"><h2 id={title} tabIndex={-1}>Retirement Shortfall Planner</h2>
          <HelpTip label="About the Retirement Shortfall Planner">Find a monthly contribution, retirement age, or spending budget. This does not change your checkup.</HelpTip>
        </div>
          <div className="comparison-choices shortfall-question-choices" role="group" aria-label="What would you like to find out?">
            {([{ key: "contribution", Icon: Coins }, { key: "age", Icon: CalendarDays }, { key: "spending", Icon: Wallet }] as const).map(({ key, Icon }) =>
              <button key={key} type="button" aria-pressed={question === key} onClick={() => {
                if (key === question) return;
                setQuestion(key);
                setEstimate(null);
                setError("");
              }}><Icon size={19} aria-hidden="true" />{retirementQuestions[key]}</button>
            )}
          </div>
      </header>
      <form className="shortfall-form" onSubmit={calculate} onChange={() => { setEstimate(null); setError(""); }}>
        <fieldset><legend>1. Your goal</legend><div className="shortfall-fields">
          <label>Current age<input type="number" min="18" max="100" step="1" required value={age || ""} onChange={e => setAge(Number(e.target.value))} /></label>
          {question !== "age" && <label>Retirement age<input type="number" min="19" max="105" step="1" required value={retirementAge || ""} onChange={e => setRetirementAge(Number(e.target.value))} /></label>}
          {question !== "spending" && <label>Monthly spending in today's SGD<input type="number" min="1" max="100000" step="any" required value={spending || ""} onChange={e => setSpending(Number(e.target.value))} /></label>}
          {question !== "contribution" && <label>Monthly contribution (SGD)<input type="number" min="0" max="100000" step="any" required value={monthly} onChange={e => setMonthly(e.target.value)} /></label>}
          <label>Plan through age<input name="end" type="number" min="20" max="110" step="1" required defaultValue={seed?.endAge ?? 100} /></label>
        </div>{question === "contribution" && age >= 18 && retirementAge > age && retirementAge <= 105 && spending > 0 && spending <= 100000 &&
          <p>At age {retirementAge}: <strong>{formatCurrency(future)}/month</strong> at 2.5% annual inflation.</p>}</fieldset>
        <fieldset><legend>2. What you already have</legend>
          {missing.length > 0 && <p>Not entered in your checkup: {missing.join(", ")}. Enter what you know below.</p>}
          <div className="shortfall-fields">
            <Balance name="Cash savings" initial={missing.includes("cash savings") ? undefined : seed?.currentCashSavings} />
            <Balance name="Retirement investments" initial={missing.includes("retirement investments") ? undefined : seed?.currentInvestments} />
          </div>
          <label className="shortfall-check"><input type="checkbox" checked={includePayout} onChange={e => setIncludePayout(e.target.checked)} /> Include a known CPF LIFE payout</label>
          {includePayout && <><div className="shortfall-fields">
            <label>Monthly CPF LIFE payout (SGD)<input name="payout" type="number" min="1" max="100000" step="any" required defaultValue={seed?.cpfLifeMonthlyOverride || undefined} /></label>
            <label>CPF LIFE start age<input name="payout-age" type="number" min="65" max="70" step="1" required defaultValue={seed?.cpfLifeStartAge ?? 65} /></label>
          </div><p>Uses your entered payout as fixed income from the later of the start age and retirement. CPF balances and contributions are not modelled here.</p></>}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <button className="primary-action" type="submit">{question === "age" ? "Find retirement age" : question === "spending" ? "Calculate retirement spending" : "Calculate monthly contribution"} <ArrowRight size={18} /></button>
      </form>
      {estimate ? <section className="contribution-simulator shortfall-result">
        <header>
          <h2 ref={resultHeading} tabIndex={-1}>Your estimate</h2>
          <p className="mix-payout">{includePayout ? "Includes your entered CPF LIFE payout." : "CPF LIFE not included."}</p>
        </header>
        <MixPreview inputs={estimate} question={question} monthly={Number(monthly)} />
      </section> : <aside className="shortfall-empty">
        <div className="shortfall-art shortfall-art--paths" aria-hidden="true" />
        <h2>Your estimate</h2>
        <p>Enter your goal and balances, then calculate to see your projection.</p>
      </aside>}
    </div>
  </main>;
}
