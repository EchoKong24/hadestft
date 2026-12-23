import { useEffect, useMemo, useState } from "react";
import { loadReference, peekReference } from "../domain/dataCache";
import { recommendCompsByOpener } from "../domain/guide";
import { itemLabelMap } from "../domain/liveBoard";
import type { ReferenceData } from "../domain/reference";
import { compMatches } from "../domain/search";
import { formatUpdated, rankFloorLabel } from "../domain/format";
import { FILTERS, type FilterId, type Tier } from "../domain/score";
import type { Dataset } from "../domain/types";
import type { CompView, ViewComp } from "../domain/view";
import { formatHash, type Route } from "../state";
import { CompCard } from "./CompCard";
import { ResilientImg } from "./ResilientImg";

const TIER_ORDER: Tier[] = ["S", "A", "B", "C"];

const TIER_NOTE: Record<Tier, string> = {
  S: "明顯領先",
  A: "高於中位",
  B: "接近中間",
  C: "目前偏弱",
};

const QUICK_TAGS = ["Ionic Spark", "K/DA", "True Damage", "心鋼之聲", "殺五社", "無盡之刃", "精進之矛"];

const MAX_OPENER_PICKS = 6;

export function Home({
  view,
  meta,
  filter,
  query,
  onFilter,
  onQuery,
  favoriteIds = [],
  onToggleFavorite,
  onClearFavorites,
  compareIds = [],
  onToggleCompare,
  onPreloadArtifacts,
  onPreloadDetail,
  onPreloadData,
  onPreloadForecast,
  onPreloadBuilder,
}: {
  view: CompView;
  meta: Dataset["meta"];
  filter: FilterId;
  query: string;
  onFilter: (filter: FilterId) => void;
  onQuery: (query: string) => void;
  favoriteIds?: string[];
  onToggleFavorite?: (id: string) => void;
  onClearFavorites?: () => void;
  compareIds?: string[];
  onToggleCompare?: (id: string) => void;
  onPreloadArtifacts?: () => void;
  onPreloadDetail?: () => void;
  onPreloadData?: () => void;
  onPreloadForecast?: () => void;
  onPreloadBuilder?: () => void;
}) {
  const [openerOpen, setOpenerOpen] = useState(false);
  const [openerPicks, setOpenerPicks] = useState<string[]>([]);
  const [openerSyncFilter, setOpenerSyncFilter] = useState(false);
  const [refData, setRefData] = useState<ReferenceData | null>(() => peekReference());
  const itemMap = useMemo(() => itemLabelMap(refData?.items ?? []), [refData]);

  useEffect(() => {
    if (peekReference()) return;
    let alive = true;
    loadReference()
      .then((data) => {
        if (alive) setRefData(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const baseComponents = useMemo(
    () => (refData?.items ?? []).filter((item) => item.category === "散件"),
    [refData],
  );
  const componentByName = useMemo(
    () => new Map(baseComponents.map((item) => [item.name, item])),
    [baseComponents],
  );
  const openerPickCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const name of openerPicks) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return counts;
  }, [openerPicks]);

  const openerAllMatches = useMemo(() => {
    if (!refData || openerPicks.length === 0) return [];
    const allComps = view.ranked.map((v) => v.comp);
    return recommendCompsByOpener(allComps, openerPicks, refData, Number.POSITIVE_INFINITY);
  }, [refData, openerPicks, view]);

  const openerMatches = useMemo(() => openerAllMatches.slice(0, 4), [openerAllMatches]);

  const openerMatchIds = useMemo(() => {
    const ids = new Set(openerAllMatches.map((m) => m.comp.id));
    if (refData && openerPicks.length > 0 && view.steal.length > 0) {
      for (const m of recommendCompsByOpener(
        view.steal.map((v) => v.comp),
        openerPicks,
        refData,
        Number.POSITIVE_INFINITY,
      )) {
        ids.add(m.comp.id);
      }
    }
    return ids;
  }, [openerAllMatches, refData, openerPicks, view.steal]);

  const syncActive = openerSyncFilter && openerPicks.length > 0 && refData !== null;
  const keep = (comp: ViewComp) =>
    compMatches(comp.comp, query, itemMap) && (!syncActive || openerMatchIds.has(comp.comp.id));
  const ranked = view.ranked.filter(keep);
  const steal = view.steal.filter(keep);

  const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const hasSearchTag = (raw: string, tag: string): boolean => {
    const clean = raw.trim();
    if (!clean) return false;
    const re = new RegExp(`(?:^|[\\s,、+])${escapeRe(tag)}(?=$|[\\s,、+])`, "iu");
    return re.test(clean);
  };

  const addOpenerPick = (name: string) => {
    setOpenerPicks((prev) => (prev.length >= MAX_OPENER_PICKS ? prev : [...prev, name]));
  };

  const removeOneOpenerPick = (name: string) => {
    setOpenerPicks((prev) => {
      const idx = prev.lastIndexOf(name);
      if (idx < 0) return prev;
      const next = [...prev.slice(0, idx), ...prev.slice(idx + 1)];
      if (next.length === 0) setOpenerSyncFilter(false);
      return next;
    });
  };

  const clearOpenerPicks = () => {
    setOpenerPicks([]);
    setOpenerSyncFilter(false);
  };

  const toggleTag = (tag: string) => {
    const clean = query.trim();
    if (hasSearchTag(clean, tag)) {
      const re = new RegExp(`(?:^|[\\s,、+])${escapeRe(tag)}(?=$|[\\s,、+])`, "giu");
      const next = clean
        .replace(re, " ")
        .replace(/^[\s,、+]+|[\s,、+]+$/g, "")
        .replace(/\s{2,}/g, " ");
      onQuery(next);
      return;
    }
    onQuery(clean ? `${clean} ${tag}` : tag);
  };

  return (
    <main className="home">
      <section className="home-hero">
        <h1>聯盟戰棋 S19 陣容攻略。</h1>
        <div className="hero-chips">
          <span>TW2 · NA1 {rankFloorLabel(meta.rankFilter)}</span>
          <a href="#/artifacts" onMouseEnter={onPreloadArtifacts} onFocus={onPreloadArtifacts}>
            神器適配表
          </a>
          <a href="#/forecast" onMouseEnter={onPreloadForecast} onFocus={onPreloadForecast}>
            版本改動／版本預測
          </a>
          <a
            href={formatHash({ name: "data", section: "items" })}
            onMouseEnter={onPreloadData}
            onFocus={onPreloadData}
          >
            裝備合成速查
          </a>
          <a
            href={formatHash({ name: "data", section: "collab" })}
            onMouseEnter={onPreloadData}
            onFocus={onPreloadData}
          >
            40 套合作查詢
          </a>
          <a href={formatHash({ name: "builder" })} onMouseEnter={onPreloadBuilder} onFocus={onPreloadBuilder}>
            互動陣容模擬器
          </a>
          <a
            href={formatHash({ name: "data", section: "odds" })}
            onMouseEnter={onPreloadData}
            onFocus={onPreloadData}
          >
            機率與刷牌計算器
          </a>
        </div>
        <p className="hero-updated">
          更新時間：
          <time dateTime={meta.generatedAt}>{formatUpdated(meta.generatedAt)}</time>
        </p>
      </section>

      <div className="tier-window" onMouseEnter={onPreloadDetail}>
        <div className="window-bar">
          <div className="window-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div role="radiogroup" aria-label="樣本門檻" className="filters">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={filter === item.id}
                className={filter === item.id ? "is-on" : ""}
                onClick={() => onFilter(item.id)}
              >
                <span>{item.label}</span>
                <small>{item.hint}</small>
              </button>
            ))}
          </div>
          <input
            className="ref-search"
            type="search"
            value={query}
            placeholder="多關鍵字反查（如：吉茵珂絲 精進之矛）"
            aria-label="搜尋陣容"
            onChange={(event) => onQuery(event.target.value)}
          />
        </div>

        <div className="opener-bar">
          <div className="opener-head">
            <button
              type="button"
              className={openerOpen ? "quick-chip is-on" : "quick-chip"}
              aria-expanded={openerOpen}
              onClick={() => setOpenerOpen((open) => !open)}
            >
              {openerOpen ? "收起開局散件反查" : "開局散件反查陣容"}
            </button>
            {openerPicks.length > 0 && (
              <>
                <div className="opener-picked-list" aria-label="已選開局散件">
                  {[...openerPickCounts.entries()].map(([name, count]) => {
                    const metaItem = componentByName.get(name);
                    return (
                      <span key={name} className="opener-picked-pill">
                        {metaItem?.icon ? (
                          <ResilientImg src={`${import.meta.env.BASE_URL}icons/set19/${metaItem.icon}`} alt="" />
                        ) : null}
                        <span>{name}</span>
                        {count > 1 && <strong className="opener-picked-qty">×{count}</strong>}
                        <button
                          type="button"
                          className="opener-picked-remove"
                          aria-label={`移除一件 ${name}`}
                          title={`移除一件 ${name}`}
                          onClick={() => removeOneOpenerPick(name)}
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className={openerSyncFilter ? "quick-chip is-on" : "quick-chip"}
                  aria-pressed={openerSyncFilter}
                  onClick={() => setOpenerSyncFilter((on) => !on)}
                >
                  {openerSyncFilter
                    ? `已同步篩選下方陣容（${openerAllMatches.length} 套）`
                    : `同步篩選下方陣容（${openerAllMatches.length} 套）`}
                </button>
                <button type="button" className="quick-chip is-clear" onClick={clearOpenerPicks}>
                  清空散件
                </button>
              </>
            )}
          </div>
          {openerOpen && (
            <div className="opener-body">
              <div className="opener-components-head">
                <span className="ref-note">
                  點擊散件加入（可重複疊加，最多 {MAX_OPENER_PICKS} 件；點上方已選標籤的 × 可單件減除）：{openerPicks.length} / {MAX_OPENER_PICKS}
                </span>
              </div>
              <div className="opener-components">
                {baseComponents.map((item) => {
                  const count = openerPickCounts.get(item.name) ?? 0;
                  const maxed = openerPicks.length >= MAX_OPENER_PICKS;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={count > 0 ? "quick-chip opener-comp-btn is-picked" : "quick-chip opener-comp-btn"}
                      disabled={maxed}
                      onClick={() => addOpenerPick(item.name)}
                    >
                      {item.icon ? <ResilientImg src={`${import.meta.env.BASE_URL}icons/set19/${item.icon}`} alt="" /> : null}
                      <span>{item.name}</span>
                      {count > 0 && <em className="opener-comp-badge">×{count}</em>}
                    </button>
                  );
                })}
              </div>
              {openerPicks.length > 0 && (
                <div className="opener-results">
                  {openerMatches.length === 0 ? (
                    <p className="ref-note">暫時沒有直接匹配的主 C 裝備，請嘗試多選一件散件。</p>
                  ) : (
                    openerMatches.map((match) => (
                      <a
                        key={match.comp.id}
                        className="opener-match-card"
                        href={formatHash({ name: "comp", id: match.comp.id, filter })}
                      >
                        <strong>{match.comp.name}</strong>
                        <span>
                          {match.craftableCarryItems.length > 0
                            ? `可直接合成：${match.craftableCarryItems.slice(0, 3).join("、")}`
                            : `可起手：${match.partialCarryItems.slice(0, 3).join("、")}`}
                        </span>
                      </a>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="window-quickbar">
          <span className="quick-label">快速反查</span>
          {QUICK_TAGS.map((tag) => {
            const on = hasSearchTag(query, tag);
            return (
              <button
                key={tag}
                type="button"
                className={on ? "quick-chip is-on" : "quick-chip"}
                aria-pressed={on}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            );
          })}
          {query.trim() && (
            <button type="button" className="quick-chip is-clear" onClick={() => onQuery("")}>
              清除條件
            </button>
          )}
        </div>

        <p className="window-subbar">
          目前 {ranked.length} 套陣容
          {syncActive ? "（已依開局散件篩選）" : ""} · 「全部」會將小樣本略向平均收縮，20–49 場標示樣本不足。
        </p>

        {(() => {
          const byId = new Map([...view.ranked, ...view.steal].map((v) => [v.comp.id, v]));
          const pinned = favoriteIds
            .map((id) => byId.get(id))
            .filter((v): v is ViewComp => Boolean(v));
          if (pinned.length === 0) return null;
          return (
            <section className="pinned-section" aria-label="我的常用陣容">
              <div className="pinned-head">
                <h2>★ 我的常用陣容（{pinned.length}）</h2>
                {onClearFavorites && (
                  <button type="button" className="quick-chip is-clear" onClick={onClearFavorites}>
                    清除全部收藏
                  </button>
                )}
              </div>
              <div className="tier-row">
                {pinned.map((comp) => (
                  <CompCard
                    key={`pin-${comp.comp.id}`}
                    view={comp}
                    href={formatHash({ name: "comp", id: comp.comp.id, filter })}
                    favorite
                    onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(comp.comp.id) : undefined}
                    compared={compareIds.includes(comp.comp.id)}
                    onToggleCompare={onToggleCompare ? () => onToggleCompare(comp.comp.id) : undefined}
                  />
                ))}
              </div>
            </section>
          );
        })()}

        {ranked.length === 0 ? (
          <p className="empty window-empty">
            {query.trim() || syncActive ? "沒有同時符合這些條件的陣容。" : "這個樣本門檻下沒有陣容。"}
          </p>
        ) : (
          <div className="tier-list">
            {TIER_ORDER.filter((tier) => view.tiers[tier].some(keep)).map((tier) => (
              <section key={tier} className="tier" aria-labelledby={`tier-${tier}`}>
                <header className="tier-label" data-tier={tier}>
                  <h2 id={`tier-${tier}`} data-tier={tier}>
                    {tier}
                  </h2>
                  <p>{TIER_NOTE[tier]}</p>
                </header>
                <div className="tier-row">
                  {view.tiers[tier].filter(keep).map((comp) => (
                    <CompCard
                      key={comp.comp.id}
                      view={comp}
                      href={formatHash({ name: "comp", id: comp.comp.id, filter })}
                      favorite={favoriteIds.includes(comp.comp.id)}
                      onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(comp.comp.id) : undefined}
                      compared={compareIds.includes(comp.comp.id)}
                      onToggleCompare={onToggleCompare ? () => onToggleCompare(comp.comp.id) : undefined}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <section className="steal" aria-labelledby="steal-title">
        <header>
          <h2 id="steal-title">偷分區</h2>
          <p>
            出場率低於 1%，綜合分或前四率明顯高過這批平均，而且至少 50 場。用來看看有沒有人已經在偷分，不是叫你無腦跟。玩家數是台服與美服的不重複人數相加。
          </p>
        </header>
        {steal.length === 0 ? (
          <p className="empty">{query.trim() ? "沒有符合的偷分陣容。" : "這個門檻下沒有符合的偷分陣容。"}</p>
        ) : (
          <div className="tier-row">
            {steal.map((comp) => (
              <CompCard
                key={comp.comp.id}
                view={comp}
                steal
                href={formatHash({ name: "comp", id: comp.comp.id, filter })}
                favorite={favoriteIds.includes(comp.comp.id)}
                onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(comp.comp.id) : undefined}
                compared={compareIds.includes(comp.comp.id)}
                onToggleCompare={onToggleCompare ? () => onToggleCompare(comp.comp.id) : undefined}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export function homeRoute(filter: FilterId): Route {
  return { name: "home", filter };
}
