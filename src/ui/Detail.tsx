import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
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
import {
  deriveRoleItemRecommendations,
  itemLabelMap,
  mergeDisplayedComp,
  resolveItem,
  type ItemLabel,
  type RecommendedRoleLoadout,
} from "../domain/liveBoard";
import type { ReferenceData } from "../domain/reference";
import { unlockConditionFor, type UnlockCondition } from "../domain/unlocks";
import { relatedComps } from "../domain/search";
import { LOW_SAMPLE_BELOW, SERVERS, type CalloutReport, type FilterId } from "../domain/score";
import type { ViewComp } from "../domain/view";
import {
  FORECAST_CALL_LABEL,
  FORECAST_PATCH,
  NEXT_PATCH,
  NEXT_PATCH_DATE,
  PATCH_19_1C,
  forecastComp,
} from "../domain/forecast";
import { formatHash } from "../state";
import type { BoardUnit, CompRecord, ItemRole, ItemSet, ServerId } from "../domain/types";
import { loadCuratedGuides, loadReference, peekCuratedGuides, peekReference } from "../domain/dataCache";
import { HexBoard } from "./HexBoard";
import { Mark } from "./Sigil";
import { Portrait } from "./Portrait";
import { ResilientImg } from "./ResilientImg";
import { TraitColumn, type TraitColumnItem } from "./TraitColumn";
import { UnlockText } from "./UnlockText";

export function Detail({
  view,
  ordered,
  filter,
  favorite = false,
  onToggleFavorite,
  compared = false,
  onToggleCompare,
}: {
  view: ViewComp;
  ordered: ViewComp[];
  filter: FilterId;
  favorite?: boolean;
  onToggleFavorite?: () => void;
  compared?: boolean;
  onToggleCompare?: () => void;
}) {
  const index = ordered.findIndex((comp) => comp.comp.id === view.comp.id);
  const prev = index > 0 ? ordered[index - 1] : undefined;
  const next = index >= 0 && index < ordered.length - 1 ? ordered[index + 1] : undefined;
  const strip = useRef<HTMLElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [boardHeight, setBoardHeight] = useState<number | null>(null);
  const [tablesOpen, setTablesOpen] = useState(true);
  const [copyState, setCopyState] = useState("");

  useEffect(() => {
    setCopyState("");
  }, [view.comp.id]);

  useEffect(() => {
    const node = boardRef.current;
    if (!node) return;
    const sync = () => {
      const next = Math.round(node.getBoundingClientRect().height);
      if (next > 0) setBoardHeight(next);
    };
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, [view.comp.id]);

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

  const { refData, itemMap, traitIconByName, guides } = useCuratedAndRef();
  const comp = useMemo(
    () => mergeDisplayedComp(view.comp, guides, itemMap),
    [view.comp, guides, itemMap],
  );
  const tempo = compTempo(comp);
  const compTraitNames = comp.traits.map((t) => t.name);
  const unlockables = useMemo(() => {
    const seen = new Set<string>();
    const list: { unit: BoardUnit; info: UnlockCondition }[] = [];
    for (const unit of comp.board) {
      if (seen.has(unit.id)) continue;
      const info = unlockConditionFor(unit, compTraitNames);
      if (!info) continue;
      seen.add(unit.id);
      list.push({ unit, info });
    }
    return list;
  }, [comp.board, compTraitNames.join(",")]);

  const unlockMap = useMemo(() => {
    const map = new Map<string, UnlockCondition>();
    for (const { unit, info } of unlockables) map.set(unit.id, info);
    return map;
  }, [unlockables]);

  const traitItems = useMemo<TraitColumnItem[]>(
    () =>
      comp.traits.map((trait) => ({
        id: trait.id,
        name: trait.name,
        icon: traitIconByName.get(trait.name) ?? null,
        count: trait.count,
        countMode: trait.countMode,
        breakpoints: trait.breakpoints,
        unique: trait.unique,
        active: trait.breakpoints.length === 0 ? trait.count > 0 : trait.count >= trait.breakpoints[0]!,
      })),
    [comp.traits, traitIconByName],
  );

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
            const encoded = formatBuilderUnits(compBoardToBuilderUnits(comp.board, refData));
            window.location.hash = formatHash({ name: "builder", u: encoded });
          }}
        >
          載入到模擬器
        </button>
        <button
          type="button"
          className="theme-toggle"
          onClick={() => {
            const units = compBoardToBuilderUnits(comp.board, refData);
            const code = encodeRiotPlannerCode(units.map((u) => u.id)) ?? encodeHadesCode(units);
            void navigator.clipboard.writeText(code).then(
              () => setCopyState("已複製陣容代碼（可於模擬器直接匯入）"),
              () => setCopyState(code),
            );
          }}
        >
          複製陣容代碼
        </button>
        {onToggleFavorite && (
          <button
            type="button"
            className={favorite ? "theme-toggle is-fav-active" : "theme-toggle"}
            aria-pressed={favorite}
            onClick={onToggleFavorite}
          >
            {favorite ? "★ 已收藏" : "☆ 收藏陣容"}
          </button>
        )}
        {onToggleCompare && (
          <button
            type="button"
            className={compared ? "theme-toggle is-cmp-active" : "theme-toggle"}
            aria-pressed={compared}
            onClick={onToggleCompare}
          >
            {compared ? "✓ 已加入對比" : "⇄ 加入對比"}
          </button>
        )}
      </p>
      {copyState && <p className="copy-result">{copyState}</p>}

      {view.weakHidden && (
        <p className="note weak-hidden-note" role="status">
          目前版本表現偏弱（平均名次高於 5.2 或前四率低於 35%），已從首頁排行榜隱藏，僅供直接連結查閱。
        </p>
      )}

      {index >= 0 && (
        <>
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
        </>
      )}

      <header className="hero">
        <div className="portrait-frame hero-portrait">
          <Portrait icon={comp.carry.icon} name={comp.carry.name} />
          <Mark icon={comp.signature.icon} kind={comp.signature.type} label={comp.signature.name} />
        </div>
        <div>
          <p className="kicker">{comp.signature.type === "augment" ? "專屬符文線" : "羈絆線"}</p>
          <h1>{comp.name}</h1>
          <p className="lede">{comp.signature.blurb}</p>
          <ul className="hero-flags">
            <li>{tempo.label} · 難度 {tempo.difficulty}</li>
            {view.weakHidden && <li>目前版本偏弱</li>}
            {view.lowSample && <li>樣本不足</li>}
            {callout && (
              <li>
                {SERVER_LABEL[callout.server]}強勢 · 前四率較{SERVER_LABEL[callout.against]}高{" "}
                {formatPoints(callout.gap)}
              </li>
            )}
          </ul>
        </div>
        <ScoreSummaryPopover view={view} comp={comp} itemMap={itemMap} shrunk={shrunk} />
      </header>

      <section
        className="stage"
        style={
          boardHeight
            ? ({ "--board-height": `${boardHeight}px` } as CSSProperties)
            : undefined
        }
      >
        <div className="stage-board" ref={boardRef}>
          <h2>
            陣容擺位 <span className="tag">推薦</span>
          </h2>
          <p className="section-note">
            官方對局資料只有最終棋盤的英雄、星級和裝備，沒有格子座標，所以這裡不能做成出場統計。下面是推薦站位，上方朝向敵人，裝備在角色下方，點擊角色頭像可查看角色頁面，左上帶鎖頭像可懸停查看解鎖條件。
          </p>
          {comp.positioningNote && <p className="note positioning-note">{comp.positioningNote}</p>}
          {comp.board.some((unit) => unit.row !== null) ? (
            <div className="board-with-traits">
              <TraitColumn traits={traitItems} />
              <HexBoard
                units={comp.board}
                carryId={comp.carry.id}
                itemIcons={iconByName(itemMap)}
                unlocks={unlockMap}
                championHref={(unit) => formatHash({ name: "champion", id: unit.id })}
              />
            </div>
          ) : (
            <p className="empty">這份資料還沒有推薦擺位。</p>
          )}
          {unlockables.length > 0 && (
            <div className="detail-unlocks">
              <h2>需解鎖英雄</h2>
              <ul className="unlock-list">
                {unlockables.map(({ unit, info }) => (
                  <li key={unit.id}>
                    <a
                      className="unlock-unit-avatar"
                      data-cost={unit.cost}
                      href={formatHash({ name: "champion", id: unit.id })}
                      title={`查看 ${unit.name}（${unit.cost} 費）角色資料`}
                    >
                      <Portrait icon={unit.icon} name={unit.name} />
                    </a>
                    <span className="unlock-badge">
                      {info.level ? `${info.level} 級` : "不限等級"}
                    </span>
                    <UnlockText text={info.condition} champions={refData?.champions} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <aside className="stage-tables" data-open={tablesOpen ? "true" : "false"}>
          <div className="stage-tables-bar">
            <button
              type="button"
              className="table-toggle"
              aria-expanded={tablesOpen}
              onClick={() => setTablesOpen((open) => !open)}
            >
              {tablesOpen ? "收起資料表" : "展開資料表"}
            </button>
            {tablesOpen && <span className="stage-tables-hint">可上下滑動</span>}
          </div>
          {tablesOpen && (
            <div className="table-stack-wrap">
              <div className="table-stack">
                <BoardTables
                  comp={comp}
                  itemMap={itemMap}
                  calloutServer={callout?.server}
                  suppressed={suppressed}
                />
              </div>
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
            {comp.transitions.map((transition, tIdx) => (
              <article key={`${transition.stage}-${tIdx}`}>
                <h3>
                  {transition.stage}
                  <small>{transition.level}</small>
                </h3>
                <p>{transition.note}</p>
                <TransitionLinks units={transition.units.map((unit) => unit.name)} ordered={ordered} currentId={comp.id} filter={filter} />
                <div className="board compact">
                  {transition.units.map((unit, uIdx) => (
                    <UnitTile key={`${transition.stage}-${unit.id}-${uIdx}`} unit={unit} carry={false} />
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
  itemMap,
  calloutServer,
  suppressed,
}: {
  comp: CompRecord;
  itemMap: ReadonlyMap<string, ItemLabel>;
  calloutServer: ServerId | undefined;
  suppressed: CalloutReport["suppressed"];
}) {
  const derivedLoadouts = useMemo(
    () => deriveRoleItemRecommendations(comp, itemMap),
    [comp, itemMap],
  );
  const roles: ItemRole[] = ["主C", "主坦", "副C"];
  const hasAnyEquipment =
    comp.itemSets.length > 0 || derivedLoadouts.length > 0 || comp.carryItems.length > 0;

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
      <h2>主C / 主坦 / 副C 裝備數據</h2>
      {!hasAnyEquipment ? (
        <p className="empty">這份資料還沒有推薦出裝。</p>
      ) : (
        <>
          <p className="section-note">
            {comp.itemSets.length > 0
              ? "勝率是這隻英雄在這套陣容裡穿上這一整套裝備時的冠軍率；若尚未累積三件套勝率則顯示攻略推薦出裝與主 C 實測出場率。"
              : "核心三角色為攻略推薦成裝；主 C 下方同時附上 Riot 對局實測單件裝備出場率。"}
          </p>
          {roles.map((role) => {
            const roleSets = comp.itemSets.filter((itemSet) => itemSet.role === role);
            const roleRecommended = derivedLoadouts.filter((row) => row.role === role);
            const showCarryRates = role === "主C" && comp.carryItems.length > 0;
            if (roleSets.length === 0 && roleRecommended.length === 0 && !showCarryRates) {
              return null;
            }
            return (
              <div key={role} className="role-block">
                <h3 className="role-heading">{role}</h3>
                {roleSets.length > 0 ? (
                  <ul className="item-sets">
                    {roleSets.map((itemSet, sIdx) => (
                      <ItemSetRow
                        key={`${itemSet.unitId}-${itemSet.items.map((item) => item.name).join()}-${sIdx}`}
                        comp={comp}
                        itemSet={itemSet}
                      />
                    ))}
                  </ul>
                ) : roleRecommended.length > 0 ? (
                  <ul className="item-sets">
                    {roleRecommended.map((row) => (
                      <RecommendedLoadoutRow key={`${row.role}-${row.unitId}`} row={row} />
                    ))}
                  </ul>
                ) : null}
                {showCarryRates && (
                  <div className="carry-item-rates" aria-label="主C對局常見裝備出場率">
                    <p className="carry-rates-label">對局常見單件（實測出場率）</p>
                    <ul className="carry-rates-list">
                      {comp.carryItems.slice(0, 6).map((entry, idx) => {
                        const label = resolveItem(entry.name, itemMap);
                        return (
                          <li key={`${label.name}-${idx}`} title={`${label.name} · 出場率 ${formatPercent(entry.rate)}`}>
                            {label.icon && (
                              <ResilientImg
                                src={`${import.meta.env.BASE_URL}icons/set19/${label.icon}`}
                                alt={label.name}
                                draggable={false}
                              />
                            )}
                            <span className="carry-rate-name">{label.name}</span>
                            <span className="carry-rate-val">{formatPercent(entry.rate)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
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
            {comp.augments.entries.map((augment, aIdx) => (
              <li key={`${augment.name}-${aIdx}`}>
                {augment.icon && (
                  <ResilientImg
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

function RecommendedLoadoutRow({ row }: { row: RecommendedRoleLoadout }) {
  return (
    <li className="item-set is-recommended">
      <a
        className="set-portrait"
        href={formatHash({ name: "champion", id: row.unitId })}
        title={`查看 ${row.unitName} 角色資料`}
      >
        <Portrait icon={row.unitIcon} name={row.unitName} />
      </a>
      <div className="item-set-body">
        <div className="item-icons">
          {row.items.map((item, idx) =>
            item.icon ? (
              <ResilientImg
                key={`${item.name}-${idx}`}
                src={`${import.meta.env.BASE_URL}icons/set19/${item.icon}`}
                alt={item.name}
                title={item.name}
                draggable={false}
              />
            ) : (
              <span key={`${item.name}-${idx}`} className="item-icon-text" title={item.name}>
                {item.name}
              </span>
            ),
          )}
        </div>
        <p className="item-set-names">
          <strong>{row.unitName}</strong>
          <span className="item-name-list">
            {row.items.map((it, idx) => (
              <span key={`${it.name}-${idx}`} className="item-name-token">
                {idx > 0 ? "· " : ""}
                {it.name}
              </span>
            ))}
          </span>
        </p>
      </div>
      <p className="item-set-rate">
        <span className="tag">推薦</span>
      </p>
    </li>
  );
}

function ItemSetRow({ comp, itemSet }: { comp: CompRecord; itemSet: ItemSet }) {
  const unit = comp.board.find((candidate) => candidate.id === itemSet.unitId);
  const winRate = itemSet.games === 0 ? 0 : itemSet.wins / itemSet.games;
  const lowSample = itemSet.games < LOW_SAMPLE_BELOW;
  const label = unit?.name ?? itemSet.unitId;
  return (
    <li className="item-set">
      <a
        className="set-portrait"
        href={formatHash({ name: "champion", id: unit?.id ?? itemSet.unitId })}
        title={`查看 ${label} 角色資料`}
      >
        <Portrait icon={unit?.icon ?? null} name={label} />
      </a>
      <div className="item-icons">
        {itemSet.items.map((item, idx) => (
          <ResilientImg
            key={`${item.name}-${idx}`}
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
    <a className="unit-link" href={formatHash({ name: "champion", id: unit.id })} title={`查看 ${unit.name} 角色資料`}>
      <article className={carry ? "unit is-carry" : "unit"} data-cost={unit.cost}>
        <div className="unit-face">
          <Portrait icon={unit.icon} name={unit.name} />
          <span className="star">{unit.stars}★</span>
        </div>
        <strong>{unit.name}</strong>
        <span className="cost">{unit.cost} 費</span>
        {unit.items.length > 0 && (
          <ul className="unit-items">
            {unit.items.map((item, idx) => (
              <li key={`${item}-${idx}`}>{item}</li>
            ))}
          </ul>
        )}
      </article>
    </a>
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

function useCuratedAndRef() {
  const [refData, setRefData] = useState<ReferenceData | null>(() => peekReference());
  const [guides, setGuides] = useState<Parameters<typeof mergeDisplayedComp>[1]>(
    () => peekCuratedGuides() ?? [],
  );

  useEffect(() => {
    let alive = true;
    if (!peekReference()) {
      void loadReference()
        .then((ref) => {
          if (alive) setRefData(ref);
        })
        .catch(() => {});
    }

    if (!peekCuratedGuides()) {
      void loadCuratedGuides()
        .then((list) => {
          if (alive) setGuides(list);
        })
        .catch(() => {});
    }

    return () => {
      alive = false;
    };
  }, []);

  const itemMap = useMemo(() => itemLabelMap(refData?.items ?? []), [refData]);
  const traitIconByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const trait of refData?.traits ?? []) {
      if (trait.name && trait.icon) map.set(trait.name, trait.icon);
    }
    return map;
  }, [refData]);

  return { refData, itemMap, traitIconByName, guides };
}

function ScoreSummaryPopover({
  view,
  comp,
  itemMap,
  shrunk,
}: {
  view: ViewComp;
  comp: CompRecord;
  itemMap: ReadonlyMap<string, ItemLabel>;
  shrunk: boolean;
}) {
  const [pinned, setPinned] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPinned(false);
    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement &&
      wrapRef.current?.contains(document.activeElement)
    ) {
      document.activeElement.blur();
    }
  }, [view.comp.id]);

  useEffect(() => {
    if (!pinned) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setPinned(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPinned(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pinned]);

  const forecast = useMemo(() => forecastComp(comp, PATCH_19_1C, itemMap), [comp, itemMap]);
  const noted = forecast.reasons.filter((reason) => reason.noteId !== "none");

  return (
    <div className="score-summary-wrap" data-open={pinned ? "true" : "false"} ref={wrapRef}>
      <button
        type="button"
        className="score-badge-trigger"
        aria-expanded={pinned}
        aria-haspopup="dialog"
        onClick={() => setPinned((open) => !open)}
      >
        <span className="score-badge-label">綜合分</span>
        <strong className="score-badge-value">{formatScore(view.score)}</strong>
        <span className="score-badge-hint">懸停／點擊看全部數據與預測</span>
      </button>
      <div className="score-popover" role="region" aria-label="陣容完整數據與版本預測">
        <div className="score-popover-head">
          <span>完整數據</span>
          <span className={`score-tier-pill is-${view.tier.toLowerCase()}`}>{view.tier} 級</span>
        </div>
        <dl className="score-popover-grid">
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
          <p className="score-popover-shrink">
            在「全部」底下，原始綜合分 {formatScore(view.rawScore)} 被略微拉向這批陣容的平均，顯示為{" "}
            {formatScore(view.score)}。場數越少，拉得越多。
          </p>
        )}
        {comp.mergedVariants && comp.mergedVariants.length > 0 && (
          <p className="score-popover-merged">
            已合併同陣容副C對局：
            {comp.mergedVariants
              .map((variant) => `${variant.carryName}（${formatInt(variant.games)} 場）`)
              .join("、")}
          </p>
        )}
        <div className="score-popover-forecast">
          <div className="score-popover-forecast-head">
            <span>{FORECAST_PATCH} 版本改動影響</span>
            <span className={`forecast-pill is-${forecast.call}`}>{FORECAST_CALL_LABEL[forecast.call]}</span>
          </div>
          {noted.length > 0 ? (
            <ul className="score-popover-reasons">
              {noted.slice(0, 3).map((reason) => (
                <li key={reason.noteId}>
                  <strong>{reason.direction === "buff" ? "加強" : "削弱"}</strong> · {reason.summary}
                </li>
              ))}
            </ul>
          ) : (
            <p className="score-popover-empty">{FORECAST_PATCH} 公告未直接改動此陣容。</p>
          )}
          <p className="score-popover-next">
            下版本 {NEXT_PATCH} 預測：預計 {NEXT_PATCH_DATE} 上線，官方尚未公開平衡改動。
          </p>
          <a className="score-popover-link" href="#/forecast">
            查看全部版本改動與預測 →
          </a>
        </div>
      </div>
    </div>
  );
}
