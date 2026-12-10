import { useEffect, useMemo, useRef, useState } from "react";
import {
  SERVER_LABEL,
  formatInt,
  formatPercent,
  formatPlace,
  formatPoints,
  formatScore,
} from "../domain/format";
import { compClipboard } from "../domain/clipboard";
import { augmentPriority, compBoardToBuilderUnits, compTempo, formatBuilderUnits } from "../domain/guide";
import { encodeHadesCode, encodeRiotPlannerCode } from "../domain/plannerCode";
import { itemLabelMap, mergeDisplayedComp, type ItemLabel } from "../domain/liveBoard";
import type { ReferenceData } from "../domain/reference";
import { unlockConditionFor } from "../domain/unlocks";
import { relatedComps } from "../domain/search";
import { LOW_SAMPLE_BELOW, SERVERS, type CalloutReport, type FilterId } from "../domain/score";
import type { ViewComp } from "../domain/view";
import { FORECAST_CALL_LABEL, FORECAST_PATCH, forecastComp } from "../domain/forecast";
import { formatHash } from "../state";
import type { BoardUnit, CompRecord, ItemRole, ItemSet, ServerId, TraitLine } from "../domain/types";
import { HexBoard } from "./HexBoard";
import { Mark } from "./Sigil";
import { Portrait } from "./Portrait";

export function Detail({
  view,
  ordered,
  filter,
}: {
  view: ViewComp;
  ordered: ViewComp[];
  filter: FilterId;
}) {
  const index = ordered.findIndex((comp) => comp.comp.id === view.comp.id);
  const prev = index > 0 ? ordered[index - 1] : undefined;
  const next = index >= 0 && index < ordered.length - 1 ? ordered[index + 1] : undefined;
  const strip = useRef<HTMLElement>(null);
  const [tablesOpen, setTablesOpen] = useState(true);
  const [copyState, setCopyState] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      const dest = event.key === "ArrowLeft" ? prev : next;
      if (!dest) return;
      event.preventDefault();
      window.location.hash = formatHash({ name: "comp", id: dest.comp.id, filter });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, filter]);

  useEffect(() => {
    const node = strip.current;
    if (!node) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const down = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      tracking = true;
      startX = event.clientX;
      startY = event.clientY;
    };
    const up = (event: PointerEvent) => {
      if (!tracking) return;
      tracking = false;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
      const dest = dx < 0 ? next : prev;
      if (!dest) return;
      window.location.hash = formatHash({ name: "comp", id: dest.comp.id, filter });
    };
    node.addEventListener("pointerdown", down);
    node.addEventListener("pointerup", up);
    return () => {
      node.removeEventListener("pointerdown", down);
      node.removeEventListener("pointerup", up);
    };
  }, [prev, next, filter]);

  const { itemMap, guides } = useCuratedAndItemMap();
  const comp = useMemo(
    () => mergeDisplayedComp(view.comp, guides, itemMap),
    [view.comp, guides, itemMap],
  );
  const tempo = compTempo(comp);
  const compTraitNames = comp.traits.map((t) => t.name);
  const unlockables = comp.board
    .map((unit) => ({ unit, info: unlockConditionFor(unit, compTraitNames) }))
    .filter((row): row is { unit: BoardUnit; info: NonNullable<ReturnType<typeof unlockConditionFor>> } => Boolean(row.info));
  const shrunk = filter === "all" && Math.abs(view.rawScore - view.score) >= 0.4;
  const callout = view.callout.labeled;
  const suppressed = view.callout.suppressed;

  return (
    <main className="detail">
      <p className="back">
        <a href={formatHash({ name: "home", filter })}>返回分層</a>
        <button
          type="button"
          className="theme-toggle"
          onClick={() => {
            const text = compClipboard(comp);
            void navigator.clipboard.writeText(text).then(
              () => setCopyState("已複製陣容"),
              () => setCopyState(text),
            );
          }}
        >
          複製陣容
        </button>
        <button
          type="button"
          className="theme-toggle"
          onClick={() => {
            void navigator.clipboard.writeText(window.location.href).then(
              () => setCopyState("已複製連結"),
              () => setCopyState(window.location.href),
            );
          }}
        >
          複製連結
        </button>
        <button
          type="button"
          className="theme-toggle"
          onClick={() => {
            void fetch(`${import.meta.env.BASE_URL}data/reference.json`)
              .then((res) => (res.ok ? (res.json() as Promise<ReferenceData>) : null))
              .catch(() => null)
              .then((refData) => {
                const encoded = formatBuilderUnits(compBoardToBuilderUnits(comp.board, refData));
                window.location.hash = formatHash({ name: "builder", u: encoded });
              });
          }}
        >
          載入到模擬器
        </button>
        <button
          type="button"
          className="theme-toggle"
          onClick={() => {
            void fetch(`${import.meta.env.BASE_URL}data/reference.json`)
              .then((res) => (res.ok ? (res.json() as Promise<ReferenceData>) : null))
              .catch(() => null)
              .then((refData) => {
                const units = compBoardToBuilderUnits(comp.board, refData);
                const code = encodeRiotPlannerCode(units.map((u) => u.id)) ?? encodeHadesCode(units);
                return navigator.clipboard.writeText(code).then(
                  () => setCopyState("已複製陣容代碼（可於模擬器直接匯入）"),
                  () => setCopyState(code),
                );
              });
          }}
        >
          複製陣容代碼
        </button>
      </p>
      {copyState && <p className="copy-result">{copyState}</p>}

      <nav className="switcher" aria-label="切換陣容" ref={strip}>
        {prev ? (
          <a href={formatHash({ name: "comp", id: prev.comp.id, filter })}>← {prev.comp.name}</a>
        ) : (
          <span className="switch-end">已經是第一套</span>
        )}
        <span className="switch-count">
          {index + 1} / {ordered.length}
        </span>
        {next ? (
          <a href={formatHash({ name: "comp", id: next.comp.id, filter })}>{next.comp.name} →</a>
        ) : (
          <span className="switch-end">已經是最後一套</span>
        )}
      </nav>
      <p className="switch-hint">左右鍵或在這條上橫向滑動，即可換下一套。順序跟目前的樣本篩選一致。</p>

      <header className="hero">
        <div className="portrait-frame hero-portrait">
          <Portrait icon={comp.carry.icon} name={comp.carry.name} />
          <Mark icon={comp.signature.icon} kind={comp.signature.type} label={comp.signature.name} />
        </div>
        <div>
          <p className="kicker">{comp.signature.type === "augment" ? "專屬符文線" : "羈絆線"}</p>
          <h1>{comp.name}</h1>
          <p className="lede">{comp.signature.blurb}</p>
          <ForecastLine comp={comp} />
          <ul className="hero-flags">
            <li>{tempo.label} · 難度 {tempo.difficulty}</li>
            {view.lowSample && <li>樣本不足</li>}
            {callout && (
              <li>
                {SERVER_LABEL[callout.server]}強勢 · 前四率較{SERVER_LABEL[callout.against]}高{" "}
                {formatPoints(callout.gap)}
              </li>
            )}
          </ul>
        </div>
      </header>

      <dl className="stat-grid">
        <div>
          <dt>綜合分</dt>
          <dd>{formatScore(view.score)}</dd>
        </div>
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
        <div>
          <dt>不重複玩家</dt>
          <dd>{formatInt(view.uniquePlayers)}</dd>
        </div>
        <div>
          <dt>出場率</dt>
          <dd>{formatPercent(view.pickRate)}</dd>
        </div>
        <div>
          <dt>層級</dt>
          <dd>{view.tier}</dd>
        </div>
      </dl>

      {shrunk && (
        <p className="note">
          在「全部」底下，原始綜合分 {formatScore(view.rawScore)} 被略微拉向這批陣容的平均，顯示為{" "}
          {formatScore(view.score)}。場數越少，拉得越多。
        </p>
      )}

      <section className="stage">
        <div className="stage-board">
          <h2>
            陣容擺位 <span className="tag">推薦</span>
          </h2>
          <p className="section-note">
            官方對局資料只有最終棋盤的英雄、星級和裝備，沒有格子座標，所以這裡不能做成出場統計。下面是推薦站位，上方朝向敵人。星級在頭像上。
          </p>
          {comp.positioningNote && <p className="note positioning-note">{comp.positioningNote}</p>}
          {comp.board.some((unit) => unit.row !== null) ? (
            <HexBoard units={comp.board} carryId={comp.carry.id} itemIcons={iconByName(itemMap)} />
          ) : (
            <p className="empty">這份資料還沒有推薦擺位。</p>
          )}
          {unlockables.length > 0 && (
            <div className="detail-unlocks">
              <h2>需解鎖英雄</h2>
              <ul className="unlock-list">
                {unlockables.map(({ unit, info }) => (
                  <li key={unit.id}>
                    <strong>{unit.name}</strong>
                    <span className="unlock-badge">
                      {info.level ? `${info.level} 級` : "不限等級"}
                    </span>
                    <span>{info.condition}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <h2>羈絆</h2>
          {comp.traits.length === 0 ? (
            <p className="empty">沒有可顯示的羈絆。</p>
          ) : (
            <ul className="traits">
              {comp.traits.map((trait) => (
                <TraitRow key={trait.id} trait={trait} />
              ))}
            </ul>
          )}
        </div>
        <aside className="stage-tables">
          <button
            type="button"
            className="table-toggle"
            aria-expanded={tablesOpen}
            onClick={() => setTablesOpen((open) => !open)}
          >
            {tablesOpen ? "收起資料表" : "展開資料表"}
          </button>
          {tablesOpen && (
            <div className="table-stack">
              <BoardTables comp={comp} calloutServer={callout?.server} suppressed={suppressed} />
            </div>
          )}
        </aside>
      </section>

      <section className="tempo-section">
        <h2>
          玩法節奏與升等時間軸 <span className="tag">推薦</span>
        </h2>
        <ol className="tempo-steps">
          {tempo.steps.map((step) => (
            <li key={step.stage}>
              <span className="tempo-stage">{step.stage}</span>
              <strong>{step.level}</strong>
              <p>{step.action}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="recommend">
        <h2>
          為什麼值得投入 <span className="tag">推薦</span>
        </h2>
        <p>{comp.commitNote}</p>
      </section>
      <section>
        <h2>
          過渡棋盤 <span className="tag">推薦</span>
        </h2>
        <p className="section-note">
          官方對局介面只給最終棋盤，這裡不是時間軸統計。低費單位都是該羈絆真正能前期上場的牌；沒有低費的羈絆，會先寫一盤自己能打的前期。
        </p>
        {comp.transitions.length === 0 ? (
          <p className="empty">這份資料還沒有推薦過渡。</p>
        ) : (
          <div className="transitions">
            {comp.transitions.map((transition) => (
              <article key={transition.stage}>
                <h3>
                  {transition.stage}
                  <small>{transition.level}</small>
                </h3>
                <p>{transition.note}</p>
                <TransitionLinks units={transition.units.map((unit) => unit.name)} ordered={ordered} currentId={comp.id} filter={filter} />
                <div className="board compact">
                  {transition.units.map((unit) => (
                    <UnitTile key={`${transition.stage}-${unit.id}`} unit={unit} carry={false} />
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}


function TransitionLinks({
  units,
  ordered,
  currentId,
  filter,
}: {
  units: string[];
  ordered: ViewComp[];
  currentId: string;
  filter: FilterId;
}) {
  const related = relatedComps(
    units,
    ordered.map((view) => ({
      id: view.comp.id,
      name: view.comp.name,
      units: view.comp.board.map((unit) => unit.name),
    })),
    currentId,
  );
  if (related.length === 0) return null;
  return (
    <p className="transition-links">
      <span className="tag">推薦</span>
      {related.map((comp) => (
        <a key={comp.id} href={formatHash({ name: "comp", id: comp.id, filter })}>
          {comp.name}
        </a>
      ))}
    </p>
  );
}

function BoardTables({
  comp,
  calloutServer,
  suppressed,
}: {
  comp: CompRecord;
  calloutServer: ServerId | undefined;
  suppressed: CalloutReport["suppressed"];
}) {
  return (
    <>
      <h2>台服與美服</h2>
      <div className="table-wrap">
        <table>
          <caption>比率先在各伺服器內計算，再等權平均。對局數只用來判斷樣本夠不夠。</caption>
          <thead>
            <tr>
              <th scope="col"> </th>
              {SERVERS.map((server) => (
                <th key={server} scope="col" className={calloutServer === server ? "is-hot" : ""}>
                  {SERVER_LABEL[server]}
                  <small>{server}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">對局</th>
              {SERVERS.map((server) => (
                <td key={server}>{formatInt(comp.servers[server].games)}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">冠軍率</th>
              {SERVERS.map((server) => (
                <td key={server}>{rate(comp.servers[server].wins, comp.servers[server].games)}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">前四率</th>
              {SERVERS.map((server) => (
                <td key={server}>{rate(comp.servers[server].top4, comp.servers[server].games)}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">平均名次</th>
              {SERVERS.map((server) => (
                <td key={server}>
                  {comp.servers[server].games === 0
                    ? "—"
                    : formatPlace(comp.servers[server].placementSum / comp.servers[server].games)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">不重複玩家</th>
              {SERVERS.map((server) => (
                <td key={server}>{formatInt(comp.servers[server].uniquePlayers)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {suppressed && (
        <p className="note">
          {SERVER_LABEL[suppressed.server]}前四率比{SERVER_LABEL[suppressed.against]}高{" "}
          {formatPoints(suppressed.gap)}，但其中一邊只有 {formatInt(suppressed.smallerSample)}{" "}
          場，少於 80 場，所以不標成強勢。
        </p>
      )}
      <h2>推薦出裝</h2>
      {comp.itemSets.length === 0 ? (
        <p className="empty">這份資料還沒有推薦出裝。</p>
      ) : (
        <>
          <p className="section-note">
            勝率是這隻英雄在這套陣容裡穿上這一整套裝備時的冠軍率，不是單件裝備的出現率。
          </p>
          {(["主C", "主坦", "副C"] as ItemRole[]).map((role) => (
            <div key={role}>
              <h3 className="role-heading">{role}</h3>
              <ul className="item-sets">
                {comp.itemSets
                  .filter((itemSet) => itemSet.role === role)
                  .map((itemSet) => (
                    <ItemSetRow key={`${itemSet.unitId}-${itemSet.items.map((item) => item.name).join()}`} comp={comp} itemSet={itemSet} />
                  ))}
              </ul>
            </div>
          ))}
        </>
      )}
      <h2>強化符文</h2>
      {comp.augments.entries.length === 0 ? (
        <p className="empty">這份資料還沒有推薦符文。</p>
      ) : (
        <>
      <p className="pattern">
        類型傾向 <strong>{comp.augments.pattern}</strong>
      </p>
      {augmentPriority(comp.augments.entries).length > 0 && (
        <p className="augment-prio" aria-label="符文優先順序">
          {augmentPriority(comp.augments.entries).map((cat, idx, arr) => (
            <span key={cat} className="prio-item">
              <span className="tag">{cat}</span>
              {idx < arr.length - 1 && <span className="prio-arrow" aria-hidden="true">→</span>}
            </span>
          ))}
        </p>
      )}
      <p className="section-note">
        出現率是這套陣容的對局裡帶過這顆符文的比例。
        {comp.signature.exclusive && " 右上角那顆符文是必要條件，不計進這三顆的類型。"}
      </p>
      {comp.signature.exclusive && (
        <p className="exclusive">
          必要條件 · {comp.signature.name}
        </p>
      )}
      <ul className="augments">
        {comp.augments.entries.map((augment) => (
          <li key={augment.name}>
            {augment.icon && (
              <img
                className="augment-icon"
                src={`${import.meta.env.BASE_URL}icons/set19/${augment.icon}`}
                alt=""
              />
            )}
            <span className="tag">{augment.category}</span>
            <strong>{augment.name}</strong>
            <span>{formatPercent(augment.rate)}</span>
          </li>
        ))}
      </ul>
        </>
      )}
    </>
  );
}

function ItemSetRow({ comp, itemSet }: { comp: CompRecord; itemSet: ItemSet }) {
  const unit = comp.board.find((candidate) => candidate.id === itemSet.unitId);
  const winRate = itemSet.games === 0 ? 0 : itemSet.wins / itemSet.games;
  const lowSample = itemSet.games < LOW_SAMPLE_BELOW;
  return (
    <li className="item-set">
      <div className="set-portrait">
        <Portrait icon={unit?.icon ?? null} name={unit?.name ?? itemSet.unitId} />
      </div>
      <div className="item-icons">
        {itemSet.items.map((item) => (
          <img
            key={item.name}
            src={`${import.meta.env.BASE_URL}icons/set19/${item.icon}`}
            alt={item.name}
            title={item.name}
          />
        ))}
      </div>
      <p className="item-set-rate">
        <span>勝率 {formatPercent(winRate)}</span>
        {lowSample && <span className="low-sample">樣本不足</span>}
        <small>{formatInt(itemSet.games)} 場</small>
      </p>
    </li>
  );
}

function UnitTile({ unit, carry }: { unit: BoardUnit; carry: boolean }) {
  return (
    <article className={carry ? "unit is-carry" : "unit"} data-cost={unit.cost}>
      <div className="unit-face">
        <Portrait icon={unit.icon} name={unit.name} />
        <span className="star">{unit.stars}★</span>
      </div>
      <strong>{unit.name}</strong>
      <span className="cost">{unit.cost} 費</span>
      {unit.items.length > 0 && (
        <ul className="unit-items">
          {unit.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

function TraitRow({ trait }: { trait: TraitLine }) {
  return (
    <li>
      <span className="trait-name">{trait.name}</span>
      <span className="trait-count">
        {trait.countMode === "stars" ? `星級 ${trait.count}` : trait.count}
      </span>
      <span className="pips">
        {trait.breakpoints.map((breakpoint) => (
          <span key={breakpoint} className={trait.count >= breakpoint ? "is-on" : ""}>
            {breakpoint}
          </span>
        ))}
      </span>
      {trait.countMode === "stars" && <span className="trait-mode">以星級合計計算</span>}
    </li>
  );
}

function rate(part: number, games: number): string {
  if (games === 0) return "—";
  return formatPercent(part / games);
}

function iconByName(map: ReadonlyMap<string, ItemLabel>): Map<string, string> {
  const icons = new Map<string, string>();
  for (const label of map.values()) {
    if (label.icon) icons.set(label.name, label.icon);
  }
  return icons;
}

function useCuratedAndItemMap() {
  const [itemMap, setItemMap] = useState<Map<string, ItemLabel>>(new Map());
  const [guides, setGuides] = useState<Parameters<typeof mergeDisplayedComp>[1]>([]);

  useEffect(() => {
    let alive = true;
    void fetch(`${import.meta.env.BASE_URL}data/reference.json`)
      .then((res) => (res.ok ? (res.json() as Promise<ReferenceData>) : null))
      .then((ref) => {
        if (!alive || !ref) return;
        setItemMap(itemLabelMap(ref.items));
      })
      .catch(() => {});

    void fetch(`${import.meta.env.BASE_URL}data/curated-guides.json`)
      .then((res) => (res.ok ? (res.json() as Promise<{ guides?: Parameters<typeof mergeDisplayedComp>[1] }>) : null))
      .then((doc) => {
        if (alive && doc?.guides) setGuides(doc.guides);
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, []);

  return { itemMap, guides };
}

function ForecastLine({ comp }: { comp: CompRecord }) {
  const forecast = forecastComp(comp);
  const noted = forecast.reasons.filter((reason) => reason.noteId !== "none");
  return (
    <p className="forecast-note">
      {FORECAST_PATCH} 預測，不是實測：{FORECAST_CALL_LABEL[forecast.call]}。
      {noted
        .slice(0, 2)
        .map((reason) => reason.summary)
        .join("")}
      <a href="#/forecast"> 看全部版本預測</a>
    </p>
  );
}


