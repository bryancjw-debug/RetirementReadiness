import { useMemo, useState } from "react";
import type { RetirementInputs } from "../types";
import { formatCurrency } from "../utils/formatters";
import { simulateContributions } from "../utils/contributionSimulator";

const dollars = new Intl.NumberFormat("en-SG", { style: "currency", currency: "SGD", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function MixPreview({ inputs }: { inputs: RetirementInputs }) {
  const [investment, setInvestment] = useState(50);
  const result = useMemo(() => simulateContributions(inputs, investment), [inputs, investment]);
  return <>
    <label className="mix-slider">Share going to investments
      <input type="range" min={0} max={100} step={5} value={investment}
        aria-valuetext={`${100 - investment}% cash, ${investment}% investments`}
        onChange={event => setInvestment(Number(event.target.value))} />
    </label>
    <div className="mix-split"><span>Cash {100 - investment}%</span><span>Investments {investment}%</span></div>
    <div className="mix-presets" role="group" aria-label="Quick allocations">
      {[0, 50, 100].map((value, i) => <button key={value} type="button" className="secondary-action"
        aria-pressed={investment === value} onClick={() => setInvestment(value)}>{["All cash", "50 / 50", "All investments"][i]}</button>)}
    </div>
    <div className="mix-estimate" aria-live="polite">{result ? <>
      <strong>{formatCurrency(result.monthly)}/month</strong>
      {result.monthly ? <p>{dollars.format(result.cash)} to cash &middot; {dollars.format(result.investments)} to investments</p>
        : <p>No new contributions are needed in this projection.</p>}
    </> : <p>{inputs.currentAge >= inputs.retirementAge ? "There are no contribution years left before retirement. Try adjusting your spending target or available resources." : "No tested contribution up to $100,000/month funds every projected year at this split. Review the timing of any large expenses as well as your spending target and retirement age."}</p>}</div>
    <p>Assumes {inputs.cashInterestRate}% cash growth and {inputs.preRetirementInvestmentReturnRate}% investment growth before retirement. Contributions stay flat until age {inputs.retirementAge}. The estimate does not model market volatility or a separate reserve, and does not change your checkup.</p>
  </>;
}
