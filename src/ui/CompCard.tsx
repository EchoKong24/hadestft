import { SERVER_LABEL, formatInt, formatPercent, formatPlace, formatScore } from "../domain/format";
import { compTempo } from "../domain/guide";
import type { CompTrend } from "../domain/types";
import type { ViewComp } from "../domain/view";
import { Mark } from "./Sigil";
import { Portrait } from "./Portrait";

const TREND_LABEL: Record<Exclude<CompTrend, "steady">, string> = {
  up: "↑ 上升",
  down: "↓ 下降",
  new: "New",
};

export function CompCard({
  view,
  href,
  steal = false,
}: {
  view: ViewComp;
  href: string;
  steal?: boolean;
}) {
  const { comp } = view;
  const callout = view.callout.labeled;
  const tempo = compTempo(comp);
  const trend = comp.trend && comp.trend !== "steady" ? comp.trend : null;

  return (
    <a className="comp-card" href={href}>
      <div className="card-visual">
        <div className="portrait-frame">
          <Portrait icon={comp.carry.icon} name={comp.carry.name} />
          <Mark icon={comp.signature.icon} kind={comp.signature.type} label={comp.signature.name} />
        </div>
        <dl className="stats">
          <div>
            <dt>平均名次</dt>
            <dd>{formatPlace(view.avgPlacement)}</dd>
          </div>
          <div>
            <dt>冠軍率</dt>
            <dd>{formatPercent(view.winRate)}</dd>
          </div>
          <div>
            <dt>前四率</dt>
            <dd>{formatPercent(view.top4Rate)}</dd>
          </div>
          <div>
            <dt>樣本</dt>
            <dd>{formatInt(view.games)} 場</dd>
          </div>
        </dl>
      </div>
      <div className="card-copy">
        <div className="card-title-row">
          <h3>{comp.carry.name}</h3>
          {trend && (
            <span className={`trend-chip is-${trend}`}>{TREND_LABEL[trend]}</span>
          )}
        </div>
        <p className="signature-name" title={comp.signature.name}>
          {comp.signature.name}
        </p>
        <p className="scoreline">
          <span className="score-label">綜合分</span> {formatScore(view.score)}
          {callout && <span className="server-chip">{SERVER_LABEL[callout.server]}強勢</span>}
        </p>
        <p className="tempo-line">{tempo.label}</p>
        {view.lowSample && <p className="low-sample">樣本不足</p>}
        {steal && (
          <p className="steal-line">
            出場率 {formatPercent(view.pickRate)} · {formatInt(view.uniquePlayers)} 位玩家
          </p>
        )}
      </div>
    </a>
  );
}
