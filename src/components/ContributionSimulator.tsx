import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { RetirementInputs } from "../types";
import { formatCurrency } from "../utils/formatters";
import { quickPlannerCapital, simulateContributions } from "../utils/contributionSimulator";
import { HelpTip } from "./HelpTip";

const dollars = new Intl.NumberFormat("en-SG", { style: "currency", currency: "SGD", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function MixPreview({ inputs }: { inputs: RetirementInputs }) {
  const [investment, setInvestment] = useState(50);
  const allCash = useMemo(() => simulateContributions(inputs, 0), [inputs]);
  const allInvestments = useMemo(() => simulateContributions(inputs, 100), [inputs]);
  const result = useMemo(() => investment === 0 ? allCash : investment === 100 ? allInvestments
    : simulateContributions(inputs, investment), [inputs, investment, allCash, allInvestments]);
  const bounds = [{ label: "All cash", amount: allCash?.monthly }, { label: "All investments", amount: allInvestments?.monthly }];
  if (allCash && allInvestments) bounds.sort((a, b) => a.amount! - b.amount!);
  const [first, last] = bounds;
  const min = Math.min(first.amount ?? 0, result?.monthly ?? Infinity);
  const max = Math.max(last.amount ?? 0, result?.monthly ?? 0);
  const position = result ? (max === min ? 50 : 100 * (result.monthly - min) / (max - min)) : 0;
  const capital = useMemo(() => quickPlannerCapital(inputs, result, investment), [inputs, result, investment]);
  const sources = [
    { name: "CPF LIFE", amount: capital.funding.cpf, colour: "var(--chart-cpf-oa)" },
    { name: "Dividends", amount: capital.funding.dividends, colour: "var(--chart-success)" },
    { name: "Asset drawdown", amount: capital.funding.drawdown, colour: "var(--chart-investments)" },
    { name: "Unfunded", amount: capital.funding.unfunded, colour: "var(--chart-error)" }
  ].filter(source => source.amount >= 0.005);
  const difference = result && allCash && investment > 0 ? result.monthly - allCash.monthly : 0;
  return <>
    <div className="mix-estimate" aria-live="polite" aria-atomic="true">{result ? <>
      <span className="mix-estimate-label">Monthly contribution target</span>
      <strong>{formatCurrency(result.monthly)}<span>/month</span></strong>
      {result.monthly ? <p>{dollars.format(result.cash)} to cash &middot; {dollars.format(result.investments)} to investments</p>
        : <p>No new contributions needed in this projection.</p>}
    </> : <p>{inputs.currentAge >= inputs.retirementAge ? "There are no contribution years left before retirement." : "No tested amount up to $100,000/month funds this goal at the selected split. Try another split or adjust your goal."}</p>}</div>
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
    <figure className="mix-comparison">
      <figcaption className="shortfall-title"><h3>Same goal, different mix</h3>
        <HelpTip label="About the allocation comparison">The dot shows your monthly contribution target between the two reference mixes. A lower estimate reflects the return assumptions, not lower risk. Market volatility and a separate reserve are not modelled.</HelpTip>
      </figcaption>
      {result && allCash && allInvestments && <div className="mix-scale" role="img" aria-label={`Selected mix: ${formatCurrency(result.monthly)} per month`}>
        <span style={{ left: `${position}%` }} />
      </div>}
      <div className="mix-scale-labels">{bounds.map(({label, amount}) => <div key={label}><span>{label}</span>
        <strong>{amount === undefined ? "No estimate" : `${formatCurrency(amount)}/mo`}</strong></div>)}</div>
      {(!allCash || !allInvestments) && <p className="mix-assumptions">No estimate means no tested amount up to $100,000/month meets the goal.</p>}
      {difference !== 0 && <p className="mix-comparison__delta"><strong>{formatCurrency(Math.abs(difference))}/mo {difference < 0 ? "less" : "more"} than all cash</strong> under these assumptions.</p>}
    </figure>
    <div className="mix-phases" aria-label="Planning assumptions">
      <div><strong>Build savings</strong><p>Cash earns {inputs.cashInterestRate}% and investments assume {inputs.preRetirementInvestmentReturnRate}% annual total return. Contributions stay flat.</p></div>
      <div><strong>Fund retirement</strong><p>At age {inputs.retirementAge}, the model assumes your invested balance moves into income funds: {inputs.passiveIncomeYieldRate}% distributions plus {inputs.retirementReturnRate}% capital growth per year, replacing the earlier {inputs.preRetirementInvestmentReturnRate}% assumption. Cash stays at {inputs.cashInterestRate}%. Drawdown covers what income doesn't.</p></div>
    </div>
    <p className="mix-assumptions">Model assumptions, not a recommendation. Returns and distributions aren’t guaranteed.</p>
    <section className="mix-growth" aria-label="Retirement capital and asset growth">
      <div className="shortfall-title"><h3>Target at age {inputs.retirementAge}</h3>
        <HelpTip label="About your retirement capital target">Estimated starting cash and investments needed to fund spending through age {inputs.endAge}, in future Singapore dollars. It uses the projected asset mix at retirement and any entered CPF LIFE payout. During retirement the model assumes {inputs.cashInterestRate}% cash interest, {inputs.retirementReturnRate}% investment growth and {inputs.passiveIncomeYieldRate}% investment income per year. It is not a guarantee or a CPF retirement sum.</HelpTip></div>
      <p className="mix-growth__metric"><span data-line="target">Needed at retirement</span><strong className="mix-growth__target">{capital.target === null ? "No target estimate" : formatCurrency(capital.target)}</strong></p>
      <p className="mix-assumptions">{capital.target !== null ? "Cash and investments needed before the first retirement withdrawal." : "No target found within the modelled range."}</p>
      <p className="mix-growth__metric"><span data-line="assets">Projected at retirement{!result ? " (no new contributions)" : ""}</span><strong>{formatCurrency(capital.projected)}</strong></p>
      <div className="mix-growth__chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={capital.growth} margin={{ top: 29, right: 12, bottom: 4, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="age" minTickGap={20} tick={{ fill: "var(--text)", fontSize: 11 }} />
            <YAxis width={57} tick={{ fill: "var(--text)", fontSize: 11 }} tickFormatter={value => formatCurrency(Number(value), { compact: true })}
              domain={[0, Math.max(1, capital.target ?? 0, ...capital.growth.map(point => point.assets))]} />
            <Tooltip labelFormatter={age => `Age ${age}`} formatter={amount => formatCurrency(Number(amount))}
              contentStyle={{ background: "var(--surface)", color: "var(--text)", borderColor: "var(--line)" }} itemStyle={{ color: "var(--text)" }} />
            {capital.target !== null && <ReferenceLine y={capital.target} stroke="var(--muted)" strokeDasharray="5 4"
              label={{ value: "Needed at retirement", position: "insideTopLeft", fill: "var(--text)", fontSize: 11 }} />}
            <Line dataKey="assets" name="Projected assets" stroke="var(--primary)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <ReferenceDot x={inputs.retirementAge} y={capital.projected} r={4} fill="var(--primary)" stroke="var(--surface)" />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mix-assumptions">Amounts in future SGD. Switching costs aren’t modelled.</p>
    </section>
    <section className="mix-growth" aria-label="First-year retirement funding">
      <h3>How your first year is funded</h3>
      <p><strong>{formatCurrency(capital.funding.spending)}</strong> needed at age {inputs.retirementAge}{!result ? " · without new contributions" : ""}</p>
      <div className="mix-funding-bar" aria-hidden="true">{sources.map(source => <span key={source.name}
        style={{ background: source.colour, flexGrow: source.amount }} />)}</div>
      <ul className="mix-funding-list">{sources.map(source => <li key={source.name}><span><i style={{background: source.colour}} />{source.name}</span>
        <strong>{formatCurrency(source.amount)}</strong></li>)}</ul>
      <p className="mix-assumptions">CPF LIFE is counted first. The breakdown shows only amounts used for spending.</p>
    </section>
  </>;
}
