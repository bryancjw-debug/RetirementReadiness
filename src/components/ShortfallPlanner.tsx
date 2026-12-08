import { useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Home } from "lucide-react";
import type { RetirementInputs } from "../types";
import { formatCurrency } from "../utils/formatters";
import { quickPlannerInputs } from "../utils/quickPlanner";
import { HelpTip } from "./HelpTip";
import { MixPreview } from "./ContributionSimulator";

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
    if (retirementAge <= age || endAge <= retirementAge || (includePayout && payoutAge > endAge)) {
      setError(retirementAge <= age ? "Choose a retirement age after your current age."
        : endAge <= retirementAge ? "Choose a planning end age after retirement."
          : "Choose a CPF LIFE start age within the planning period.");
      return;
    }
    setEstimate(quickPlannerInputs({ age, retirementAge, endAge, spending, payoutAge,
      cash: number("Cash savings"), investments: number("Retirement investments"),
      payout: includePayout ? number("payout") : 0 }));
    requestAnimationFrame(() => resultHeading.current?.focus());
  }

  return <main className="app-shell app-shell--compact" data-home-screen aria-labelledby={title}>
    <section className="hero"><h1>RetirementReadiness</h1><div className="hero-actions">
      <button className="secondary-action" type="button" onClick={onBack}><Home size={18} /> {seed ? "Back to results" : "Home"}</button>
      {themeControl}
    </div></section>
    <div className="shortfall-layout">
      <form className="shortfall-form" onSubmit={calculate} onChange={() => { setEstimate(null); setError(""); }}>
        <div className="shortfall-title"><h2 id={title} tabIndex={-1}>Retirement Shortfall Planner</h2>
          <HelpTip label="About the Retirement Shortfall Planner">Estimate a monthly amount to save or invest until retirement. This does not change your checkup.</HelpTip>
        </div>
        {!estimate && <div className="shortfall-art shortfall-art--paths" aria-hidden="true" />}
        <fieldset><legend>1. Your goal</legend><div className="shortfall-fields">
          <label>Current age<input type="number" min="18" max="100" step="1" required value={age || ""} onChange={e => setAge(Number(e.target.value))} /></label>
          <label>Retirement age<input type="number" min="19" max="105" step="1" required value={retirementAge || ""} onChange={e => setRetirementAge(Number(e.target.value))} /></label>
          <label>Monthly spending in today's SGD<input type="number" min="1" max="100000" step="any" required value={spending || ""} onChange={e => setSpending(Number(e.target.value))} /></label>
          <label>Plan through age<input name="end" type="number" min="20" max="110" step="1" required defaultValue={seed?.endAge ?? 100} /></label>
        </div>{age >= 18 && retirementAge > age && retirementAge <= 105 && spending > 0 && spending <= 100000 &&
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
        <button className="primary-action" type="submit">Calculate monthly contribution <ArrowRight size={18} /></button>
      </form>
      {estimate && <section className="contribution-simulator shortfall-result">
        <header>
          <h2 ref={resultHeading} tabIndex={-1}>3. Compare monthly contributions</h2>
          <p className="mix-payout">{includePayout ? "Includes your entered CPF LIFE payout." : "CPF LIFE not included."}</p>
        </header>
        {includePayout && estimate.customIncomeStreams[0]?.startAge > estimate.retirementAge && <section className="shortfall-bridge" aria-label="Gap before CPF LIFE">
          <div className="shortfall-art shortfall-art--bridge" aria-hidden="true" />
          <div className="cpf-bridge">
            <div><strong>Age {estimate.retirementAge}</strong><span>Retirement starts</span></div>
            <span className="cpf-bridge__gap">{estimate.customIncomeStreams[0].startAge - estimate.retirementAge} years before CPF LIFE</span>
            <div><strong>Age {estimate.customIncomeStreams[0].startAge}</strong><span>CPF LIFE starts</span></div>
          </div>
        </section>}
        <MixPreview inputs={estimate} />
      </section>}
    </div>
  </main>;
}
