import { useState } from "react";
import { CalendarDays, Coins, Wallet } from "lucide-react";
import type { RoomPlan } from "../utils/spendingRoom";
import { formatCurrency } from "../utils/formatters";
import { retirementQuestions, scenarioPerson, solveRetirementQuestion, type RetirementQuestion } from "../utils/retirementQuestions";
import { HelpTip } from "./HelpTip";

type Comparison = ReturnType<typeof solveRetirementQuestion>;
const questionIcons = { age: CalendarDays, contribution: Coins, spending: Wallet };

export function RetirementComparison({ plan, incomplete = false, onApply }: {
  plan: RoomPlan; incomplete?: boolean; onApply: (scenario: RoomPlan) => void;
}) {
  const [question, setQuestion] = useState<RetirementQuestion>("age");
  const [person, setPerson] = useState<0 | 1>(0);
  const [mixOverride, setMixOverride] = useState<number | null>(null);
  const [tested, setTested] = useState<{ plan: RoomPlan; result: Comparison }>();
  const household = "household" in plan ? plan.household : undefined;
  const inputs = scenarioPerson(plan, person);
  const monthly = inputs.cashSavingsContribution + inputs.investmentContribution;
  const mix = mixOverride ?? (monthly ? inputs.investmentContribution / monthly * 100 : 50);
  const currentSpending = (household?.retirementSpendingAnnual ?? inputs.retirementSpendingAnnual) / 12;
  const result = tested?.plan === plan ? tested.result : undefined;
  const startAge = result ? scenarioPerson(result.scenario, person).retirementAge : inputs.retirementAge;
  const spendingOffset = result && "household" in result.scenario
    ? Math[result.scenario.household.retirementStart === "both" ? "max" : "min"](...result.scenario.household.people.map(member => member.inputs.retirementAge - member.inputs.currentAge))
    : startAge - inputs.currentAge;
  const inflation = household?.retirementSpendingInflationRate ?? inputs.retirementSpendingInflationRate;
  return <section className="retirement-comparison" aria-label="Explore your options">
    <header className="comparison-header"><div><h3>Explore your options</h3>
      <p className="mix-assumptions">Compare changes using your detailed plan.</p></div></header>
    {incomplete ? <p>Complete the missing balances in Edit assumptions before comparing scenarios.</p> : <div className="shortfall-fields">
      <div className="comparison-choices retirement-question" role="group" aria-label="What would you like to find out?">
        {(["age","contribution","spending"] as const).map(key => {
          const Icon = questionIcons[key];
          return <button type="button" key={key} aria-pressed={question === key} onClick={() => {
            if (question !== key) { setQuestion(key); setTested(undefined); }
          }}><Icon size={19} aria-hidden="true" />{retirementQuestions[key]}</button>;
        })}
      </div>
      {household && question !== "spending" && <label className="retirement-question">Whose {question === "age" ? "retirement age" : "contribution"} should change?<select value={person} onChange={event => {
        setPerson(event.target.value === "1" ? 1 : 0); setTested(undefined); setMixOverride(null);
      }}>{household.people.map((member, index) => <option key={member.id} value={index}>{member.label}</option>)}</select></label>}
      <dl className="comparison-facts retirement-question">
        {question !== "age" && <div><dt>Retirement age</dt><dd>{household ? household.people.map(member => `${member.label}: ${member.inputs.retirementAge}`).join(" · ") : inputs.retirementAge}</dd></div>}
        {question !== "spending" && <div><dt>{household ? "Household base spending today" : "Base spending today"}</dt><dd>{formatCurrency(currentSpending)}/mo</dd></div>}
        {question !== "contribution" && <div><dt>Current monthly contributions</dt><dd>{household ? household.people.map(member => `${member.label}: ${formatCurrency(member.inputs.cashSavingsContribution + member.inputs.investmentContribution)}`).join(" · ") : formatCurrency(monthly)}</dd></div>}
      </dl>
      {question === "contribution" && <label className="retirement-question">Share of new contributions going to investments: {Math.round(mix)}%
        <input type="range" min={0} max={100} step="any" value={mix} onChange={event => { setMixOverride(Number(event.target.value)); setTested(undefined); }} />
      </label>}
      <div className="shortfall-title retirement-question"><button type="button" className="secondary-action" onClick={() => {
        setTested({ plan, result: solveRetirementQuestion(plan, question, person, mix) });
      }}>Compare scenario</button><HelpTip label="About detailed comparisons">The projection keeps your financial assumptions, including the current withdrawal policy. Changing a retirement age moves retirement-linked cashflows but preserves the planning horizon. Dollar searches approximate the threshold in $10 steps up to $100,000 per month.</HelpTip></div>
      {result !== undefined && <div role="status" className="mix-estimate retirement-question">
        {result ? <>
          <strong>{question === "age" ? `Age ${result.value}` : `${result.atLimit ? "At least " : ""}${formatCurrency(result.value)}/month`}</strong>
          {question === "age" ? <>
            <p>{household ? `For ${household.people[person].label}; the other partner’s age stays fixed. ` : ""}Funded through age {result.horizon} under these assumptions.</p>
            {result.earlierGap !== undefined && <p>Retiring at {result.value - 1} first falls short at age {result.earlierGap}.</p>}
          </> : question === "spending" ? <p>Base spending in today’s SGD; {formatCurrency(result.value * (1 + inflation / 100) ** spendingOffset)}/month when retirement spending begins.</p>
            : <p>Total contribution {household ? `for ${household.people[person].label}` : "from today"}, not an extra amount. {formatCurrency(result.value * (1 - mix / 100))} cash · {formatCurrency(result.value * mix / 100)} investments per month.</p>}
          <button type="button" className="primary-action" onClick={() => { onApply(result.scenario); setTested(undefined); }}>Use this scenario</button>
          <p className="mix-assumptions">Your plan changes only when you apply this scenario.</p>
        </> : <p>{question === "age" ? "No tested retirement age funds every projected year." : "No estimate found within the tested range under these assumptions."}</p>}
      </div>}
    </div>}
  </section>;
}
