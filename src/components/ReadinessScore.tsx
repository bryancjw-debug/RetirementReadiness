import { BadgeCheck, CircleAlert, ClipboardList } from "lucide-react";
import { formatPercent } from "../utils/formatters";

export function ReadinessScore({ percent, funded, incomplete = false }: {
  percent: number; funded: boolean; incomplete?: boolean;
}) {
  const Icon = incomplete ? ClipboardList : funded ? BadgeCheck : CircleAlert;
  return <div className="readiness-score" data-status={incomplete ? "incomplete" : funded ? "funded" : "gap"}>
    <Icon size={30} aria-hidden="true" />
    <div><span>Retirement readiness</span><strong>{formatPercent(percent)}</strong>
      <small>{incomplete ? "Provisional: missing balances" : funded ? "Projected spending funded" : "Projected funding gap"}</small></div>
  </div>;
}
