import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { RetirementInputs } from "../types";
import { formatCurrency } from "../utils/formatters";
import { quickPlannerCapital, simulateContributions } from "../utils/contributionSimulator";
import { HelpTip } from "./HelpTip";
import { solveRetirementQuestion, type RetirementQuestion } from "../utils/retirementQuestions";

const dollars = new Intl.NumberFormat("en-SG", { style: "currency", currency: "SGD", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function MixPreview({ inputs: initial, question = "contribution", monthly = 0 }: { inputs: RetirementInputs; question?: RetirementQuestion; monthly?: number }) {
  const [investment, setInvestment] = useState(50);
  const contributionMode = question === "contribution";
  const fixed = useMemo(() => ({ monthly, cash: monthly * (100 - investment) / 100, investments: monthly * investment / 100 }), [monthly, investment]);
  const solution = useMemo(() => contributionMode ? null : solveRetirementQuestion({
    individual: { ...initial, cashSavingsContribution: fixed.cash, investmentContribution: fixed.investments }
  }, question, 0, investment), [contributionMode, initial, fixed, question, investment]);
  const inputs = solution && "individual" in solution.scenario ? solution.scenario.individual : initial;
  const allCash = useMemo(() => contributionMode ? simulateContributions(initial, 0) : null, [initial, contributionMode]);
  const allInvestments = useMemo(() => contributionMode ? simulateContributions(initial, 100) : null, [initial, contributionMode]);
  const result = useMemo(() => !contributionMode ? fixed : investment === 0 ? allCash : investment === 100 ? allInvestments
    : simulateContributions(initial, investment), [initial, investment, allCash, allInvestments, contributionMode, fixed]);
  const bounds = [{ label: "All cash", amount: allCash?.monthly }, { label: "All investments", amount: allInvestments?.monthly }];
  if (allCash && allInvestments) bounds.sort((a, b) => a.amount! - b.amount!);
  const [first, last] = bounds;
  const min = Math.min(first.amount ?? 0, result?.monthly ?? Infinity);
  const max = Math.max(last.amount ?? 0, result?.monthly ?? 0);
  const position = result ? (max === min ? 50 : 100 * (result.monthly - min) / (max - min)) : 0;
  const capital = useMemo(() => contributionMode || solution ? quickPlannerCapital(inputs, result, investment) : null, [inputs, result, investment, contributionMode, solution]);
  const payoutAge = inputs.customIncomeStreams[0]?.startAge;
  const futureSpending = solution && solution.value * (1 + inputs.retirementSpendingInflationRate / 100) ** (inputs.retirementAge - inputs.currentAge);
  const sources = [
    { name: "CPF LIFE", amount: capital?.funding.cpf ?? 0, colour: "var(--chart-cpf-oa)" },
    { name: "Dividends", amount: capital?.funding.dividends ?? 0, colour: "var(--chart-success)" },
    { name: "Asset drawdown", amount: capital?.funding.drawdown ?? 0, colour: "var(--chart-investments)" },
    { name: "Unfunded", amount: capital?.funding.unfunded ?? 0, colour: "var(--chart-error)" }
  ].filter(source => source.amount >= 0.005);
  const difference = result && allCash && investment > 0 ? result.monthly - allCash.monthly : 0;
  return <>
    <div className="mix-estimate" aria-live="polite" aria-atomic="true">{!contributionMode ? solution ? <>
      <span className="mix-estimate-label">{question === "age" ? "Earliest retirement age tested" : "Monthly spending in today's SGD"}</span>
      <strong>{question === "age" ? `Age ${solution.value}` : `${solution.atLimit ? "At least " : ""}${formatCurrency(solution.value)}/month`}</strong>
      <p>{question === "age" ? `Funded through age ${inputs.endAge} under these assumptions.` : `${formatCurrency(futureSpending ?? 0)}/month at age ${inputs.retirementAge}.`}</p>
      {question === "age" && solution.earlierGap !== undefined && <p>Retiring at {solution.value - 1} first falls short at age {solution.earlierGap}.</p>}
    </> : <p>{question === "age" ? `No tested retirement age funds the goal through age ${initial.endAge}.` : "No funded spending estimate under these assumptions."}</p> : result ? <>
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
    {!contributionMode && <p className="mix-assumptions">{dollars.format(fixed.cash)} to cash &middot; {dollars.format(fixed.investments)} to investments per month.</p>}
    <div className="mix-presets" role="group" aria-label="Quick allocations">
      {[0, 50, 100].map((value, i) => <button key={value} type="button" className="secondary-action"
        aria-pressed={investment === value} onClick={() => setInvestment(value)}>{["All cash", "50 / 50", "All investments"][i]}</button>)}
    </div>
    {contributionMode && <figure className="mix-comparison">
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
    </figure>}
    {question === "age" && solution && <ol className="retirement-age-timeline" aria-label="Retirement timeline">
      {[
        { age: inputs.retirementAge, label: "Retire" },
        ...(payoutAge === undefined ? [] : [{ age: Math.max(inputs.currentAge, payoutAge), label: payoutAge < inputs.currentAge ? "CPF LIFE already started" : "CPF LIFE starts" }]),
        { age: inputs.endAge, label: "Plan ends" }
      ].sort((a, b) => a.age - b.age).map(event => <li key={event.label}><strong>Age {event.age}</strong><span>{event.label}</span></li>)}
    </ol>}
    {capital && payoutAge !== undefined && payoutAge > inputs.retirementAge && <section className="shortfall-bridge" aria-label="Gap before CPF LIFE">
      <div className="shortfall-art shortfall-art--bridge" aria-hidden="true" />
      <div className="cpf-bridge">
        <div><strong>Age {inputs.retirementAge}</strong><span>Retirement starts</span></div>
        <span className="cpf-bridge__gap">{payoutAge - inputs.retirementAge} years before CPF LIFE</span>
        <div><strong>Age {payoutAge}</strong><span>CPF LIFE starts</span></div>
      </div>
    </section>}
    {capital && <>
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
    <div className="mix-phases" aria-label="Planning assumptions">
      <div><strong>Build savings</strong><p>Cash earns {inputs.cashInterestRate}% and investments assume {inputs.preRetirementInvestmentReturnRate}% annual total return. Contributions stay flat.</p></div>
      <div><strong>Fund retirement</strong><p>At age {inputs.retirementAge}, the model assumes your invested balance moves into income funds: {inputs.passiveIncomeYieldRate}% distributions plus {inputs.retirementReturnRate}% capital growth per year, replacing the earlier {inputs.preRetirementInvestmentReturnRate}% assumption. Cash stays at {inputs.cashInterestRate}%. Drawdown covers what income doesn't.</p></div>
      <p className="mix-assumptions">Model assumptions, not a recommendation. Returns and distributions aren’t guaranteed.</p>
    </div>
    </>}
  </>;
}
