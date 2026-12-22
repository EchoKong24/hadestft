import { useEffect, useMemo, useRef, useState } from "react";
import {
  ARTIFACT_TIERS,
  MIN_ARTIFACT_SAMPLE,
  buildArtifactCatalog,
  buildHeroArtifactIndex,
  filterHoldersByComp,
  matchesArtifactSearch,
  type ArtifactGuidesDoc,
  type ArtifactHolderView,
  type ArtifactStatsDoc,
  type ArtifactTier,
  type ArtifactView,
  type ResolvedPairItem,
} from "../domain/artifacts";
import type { ChampionDetailEntry } from "../domain/championDetails";
import {
  loadArtifactGuides,
  loadArtifactStats,
  loadChampionDetails,
  loadReference,
  peekArtifactGuides,
  peekArtifactStats,
  peekChampionDetails,
  peekReference,
} from "../domain/dataCache";
import { formatInt, formatPlace } from "../domain/format";
import type { ReferenceData } from "../domain/reference";
import type { ViewComp } from "../domain/view";
import { formatHash, type Route } from "../state";
import { Portrait } from "./Portrait";
import { ResilientImg } from "./ResilientImg";
import { PageSkeleton } from "./Skeleton";

type LoadState =
  | { status: "loading" }
  | {
      status: "ready";
      ref: ReferenceData;
      guides: ArtifactGuidesDoc;
      stats: ArtifactStatsDoc | null;
      details: Record<string, ChampionDetailEntry>;
    }
  | { status: "error"; message: string };

const HERO_COSTS = [1, 2, 3, 4, 5, 7] as const;

function formatDelta(delta: number): string {
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(2)}`;
}

function deltaClass(delta: number): string {
  if (delta <= -0.15) return "is-good";
  if (delta >= 0.15) return "is-bad";
  return "is-neutral";
}

function PairItemBadge({
  item,
  artifact,
}: {
  item?: ResolvedPairItem;
  artifact?: { name: string; icon: string; stats: string[]; shortDesc: string };
}) {
  const name = artifact ? artifact.name : item?.name ?? "";
  const icon = artifact ? artifact.icon : item?.icon ?? null;
  const stats = artifact ? artifact.stats : item?.refItem?.stats ?? [];
  const desc = artifact ? artifact.shortDesc : item?.refItem?.effect ?? "";

  return (
    <span className={artifact ? "art-item-pill is-artifact" : "art-item-pill"} tabIndex={0}>
      {icon ? (
        <ResilientImg src={`${import.meta.env.BASE_URL}icons/set19/${icon}`} alt={name} draggable={false} />
      ) : (
        <span className="art-item-fallback">{name.slice(0, 1)}</span>
      )}
      <span className="art-item-tip" role="tooltip">
        <strong>{name}</strong>
        {stats.length > 0 && <span className="art-item-tip-stats">{stats.join(" · ")}</span>}
        {desc && <span className="art-item-tip-desc">{desc.split("\n").slice(0, 2).join(" ")}</span>}
      </span>
    </span>
  );
}

export function ArtifactPage({
  mode,
  selectedArtifactId,
  selectedChampionId,
  selectedCompId,
  ranked,
  onNavigate,
}: {
  mode: "artifact" | "champion";
  selectedArtifactId: string;
  selectedChampionId: string;
  selectedCompId: string;
  ranked: ViewComp[] | null;
  onNavigate: (route: Route) => void;
}) {
  const [state, setState] = useState<LoadState>(() => {
    const ref = peekReference();
    const guides = peekArtifactGuides();
    const details = peekChampionDetails();
    if (ref && guides && details) {
      return {
        status: "ready",
        ref,
        guides,
        stats: peekArtifactStats(),
        details: details.champions,
      };
    }
    return { status: "loading" };
  });

  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"tier" | "popular">("tier");
  const [costFilter, setCostFilter] = useState<number | null>(null);
  const [showAllRows, setShowAllRows] = useState(false);
  const [compMenuOpen, setCompMenuOpen] = useState(false);
  const [compSearch, setCompSearch] = useState("");
  const compMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cachedRef = peekReference();
    const cachedGuides = peekArtifactGuides();
    const cachedDetails = peekChampionDetails();
    if (cachedRef && cachedGuides && cachedDetails) {
      setState({
        status: "ready",
        ref: cachedRef,
        guides: cachedGuides,
        stats: peekArtifactStats(),
        details: cachedDetails.champions,
      });
      return;
    }

    let alive = true;
    Promise.all([
      loadReference(),
      loadArtifactGuides(),
      loadArtifactStats().catch(() => null),
      loadChampionDetails().catch(() => null),
    ])
      .then(([ref, guides, stats, detailsDoc]) => {
        if (!alive) return;
        setState({
          status: "ready",
          ref,
          guides,
          stats,
          details: detailsDoc?.champions ?? {},
        });
      })
      .catch(() => {
        if (alive) setState({ status: "error", message: "讀不到神器適配資料，請稍後重試。" });
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setShowAllRows(false);
  }, [selectedArtifactId, selectedChampionId, selectedCompId, mode]);

  useEffect(() => {
    if (!compMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (compMenuRef.current && !compMenuRef.current.contains(event.target as Node)) {
        setCompMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCompMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [compMenuOpen]);

  const catalog = useMemo(() => {
    if (state.status !== "ready") return [];
    return buildArtifactCatalog(state.guides, state.stats, state.ref, state.details);
  }, [state]);

  const heroIndex = useMemo(() => {
    if (state.status !== "ready") return [];
    return buildHeroArtifactIndex(catalog, state.ref, state.details);
  }, [catalog, state]);

  const selectedComp = useMemo(() => {
    if (!selectedCompId || !ranked) return null;
    return ranked.find((v) => v.comp.id === selectedCompId) ?? null;
  }, [ranked, selectedCompId]);

  const filteredComps = useMemo(() => {
    if (!ranked) return [];
    const needle = compSearch.trim().toLocaleLowerCase("zh-Hant");
    if (!needle) return ranked.slice(0, 24);
    return ranked
      .filter(
        (v) =>
          v.comp.name.toLocaleLowerCase("zh-Hant").includes(needle) ||
          v.comp.carry.name.toLocaleLowerCase("zh-Hant").includes(needle) ||
          v.comp.signature.name.toLocaleLowerCase("zh-Hant").includes(needle),
      )
      .slice(0, 20);
  }, [ranked, compSearch]);

  const filteredArtifacts = useMemo(() => {
    const matched = catalog.filter((a) => matchesArtifactSearch(a, query));
    if (sortBy === "popular") {
      return [...matched].sort((a, b) => {
        if (a.hasLiveStats && b.hasLiveStats && a.games !== b.games) return b.games - a.games;
        return a.popularity - b.popularity;
      });
    }
    return matched;
  }, [catalog, query, sortBy]);

  const activeArtifact: ArtifactView | null = useMemo(() => {
    if (catalog.length === 0) return null;
    if (selectedArtifactId) {
      const exact = catalog.find((a) => a.id === selectedArtifactId);
      if (exact) return exact;
    }
    return (
      filteredArtifacts[0] ??
      catalog.find((a) => a.id === "DA_Artifact_GamblersBlade") ??
      catalog[0] ??
      null
    );
  }, [catalog, filteredArtifacts, selectedArtifactId]);

  const filteredHeroes = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("zh-Hant");
    const compUnitIds = selectedComp
      ? new Set([...selectedComp.comp.board.map((u) => u.id), selectedComp.comp.carry.id])
      : null;

    return heroIndex.filter((entry) => {
      if (compUnitIds && !compUnitIds.has(entry.champion.id)) return false;
      if (costFilter !== null && entry.champion.cost !== costFilter) return false;
      if (!needle) return true;
      if (entry.champion.name.toLocaleLowerCase("zh-Hant").includes(needle)) return true;
      if (entry.champion.traits.some((t) => t.toLocaleLowerCase("zh-Hant").includes(needle))) return true;
      if (entry.matches.some((m) => m.artifactName.toLocaleLowerCase("zh-Hant").includes(needle))) return true;
      return false;
    });
  }, [heroIndex, query, costFilter, selectedComp]);

  const activeHero = useMemo(() => {
    if (heroIndex.length === 0) return null;
    if (selectedChampionId) {
      const exact = heroIndex.find(
        (h) =>
          h.champion.id === selectedChampionId ||
          h.champion.name.toLocaleLowerCase("zh-Hant") === selectedChampionId.toLocaleLowerCase("zh-Hant"),
      );
      if (exact) return exact;
    }
    return filteredHeroes[0] ?? heroIndex[0] ?? null;
  }, [heroIndex, filteredHeroes, selectedChampionId]);

  const scopedHolders: ArtifactHolderView[] = useMemo(() => {
    if (!activeArtifact) return [];
    return filterHoldersByComp(activeArtifact.holders, selectedComp?.comp ?? null);
  }, [activeArtifact, selectedComp]);

  if (state.status === "loading") {
    return <PageSkeleton label="正在載入神器適配資料" />;
  }

  if (state.status === "error") {
    return (
      <main className="art-page">
        <p className="empty">{state.message}</p>
      </main>
    );
  }

  const updateRoute = (patch: Partial<Extract<Route, { name: "artifacts" }>>) => {
    onNavigate({
      name: "artifacts",
      mode: patch.mode ?? mode,
      artifactId: patch.artifactId !== undefined ? patch.artifactId : selectedArtifactId,
      championId: patch.championId !== undefined ? patch.championId : selectedChampionId,
      compId: patch.compId !== undefined ? patch.compId : selectedCompId,
    });
  };

  const top3Holders = scopedHolders.slice(0, 3);
  const restHolders = scopedHolders.slice(3);
  const visibleRestHolders = showAllRows ? restHolders : restHolders.slice(0, 3);
  const hiddenRestCount = Math.max(0, restHolders.length - visibleRestHolders.length);

  return (
    <main className="art-page">
      <header className="art-page-head">
        <div className="art-head-title">
          <h1>神器適配</h1>
          <span className="art-patch-pill">聯盟戰棋 {state.guides.patch}</span>
          <span className="art-head-sub">
            32 件奧恩神器 · 專家適配表＋TW2/NA1 實測累積
            {state.stats && state.stats.totalBoards > 0
              ? `（已收錄 ${formatInt(state.stats.totalBoards)} 盤面）`
              : ""}
          </span>
        </div>

        <div className="art-scope-bar" ref={compMenuRef}>
          <button
            type="button"
            className={!selectedComp ? "art-scope-btn is-on" : "art-scope-btn"}
            aria-pressed={!selectedComp}
            onClick={() => {
              setCompMenuOpen(false);
              updateRoute({ compId: "" });
            }}
          >
            全局資料
          </button>
          <button
            type="button"
            className={selectedComp ? "art-scope-btn is-on" : "art-scope-btn"}
            aria-expanded={compMenuOpen}
            aria-haspopup="listbox"
            onClick={() => setCompMenuOpen((open) => !open)}
          >
            {selectedComp ? selectedComp.comp.name : "選陣容"}
            <span className="art-caret" aria-hidden="true">▾</span>
          </button>
          {compMenuOpen && (
            <div className="art-comp-menu" role="listbox" aria-label="篩選特定陣容">
              <input
                type="search"
                className="art-comp-search"
                value={compSearch}
                placeholder="搜尋陣容或主C…"
                onChange={(e) => setCompSearch(e.target.value)}
                autoFocus
              />
              <div className="art-comp-list">
                {selectedComp && (
                  <button
                    type="button"
                    className="art-comp-opt is-reset"
                    onClick={() => {
                      setCompMenuOpen(false);
                      setCompSearch("");
                      updateRoute({ compId: "" });
                    }}
                  >
                    恢復全局資料（不限陣容）
                  </button>
                )}
                {filteredComps.map((v) => (
                  <button
                    key={v.comp.id}
                    type="button"
                    role="option"
                    aria-selected={selectedComp?.comp.id === v.comp.id}
                    className={selectedComp?.comp.id === v.comp.id ? "art-comp-opt is-on" : "art-comp-opt"}
                    onClick={() => {
                      setCompMenuOpen(false);
                      setCompSearch("");
                      updateRoute({ compId: v.comp.id });
                    }}
                  >
                    <span className="art-comp-opt-av">
                      <Portrait icon={v.comp.carry.icon} name={v.comp.carry.name} />
                    </span>
                    <span className="art-comp-opt-name">{v.comp.name}</span>
                    <span className={`score-tier-pill is-${v.tier.toLowerCase()}`}>{v.tier}</span>
                  </button>
                ))}
                {filteredComps.length === 0 && <p className="art-comp-empty">找不到符合的陣容</p>}
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="art-workspace">
        {/* LEFT SIDEBAR */}
        <aside className="art-sidebar" aria-label="神器與英雄切換列表">
          <div className="art-mode-tabs" role="tablist" aria-label="檢視模式">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "artifact"}
              className={mode === "artifact" ? "is-on" : ""}
              onClick={() => updateRoute({ mode: "artifact" })}
            >
              按神器
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "champion"}
              className={mode === "champion" ? "is-on" : ""}
              onClick={() => updateRoute({ mode: "champion" })}
            >
              按英雄
            </button>
          </div>

          <div className="art-search-wrap">
            <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
              <path
                fill="currentColor"
                fillRule="evenodd"
                d="M9 3.5a5.5 5.5 0 1 0 3.473 9.766l3.63 3.63a.75.75 0 1 0 1.06-1.06l-3.63-3.63A5.5 5.5 0 0 0 9 3.5ZM5 9a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z"
                clipRule="evenodd"
              />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === "artifact"
                  ? "搜神器、英雄或外號（如：金身、火炮、魚骨頭）"
                  : "搜尋英雄、羈絆或神器名稱…"
              }
              aria-label="搜尋神器或英雄"
            />
          </div>

          {mode === "artifact" ? (
            <>
              <div className="art-sort-bar">
                <span className="art-sort-title">全局強度</span>
                <div className="art-sort-pills" role="group" aria-label="排序方式">
                  <button
                    type="button"
                    className={sortBy === "tier" ? "is-on" : ""}
                    onClick={() => setSortBy("tier")}
                  >
                    強度
                  </button>
                  <button
                    type="button"
                    className={sortBy === "popular" ? "is-on" : ""}
                    onClick={() => setSortBy("popular")}
                  >
                    熱門
                  </button>
                </div>
              </div>

              {filteredArtifacts.length === 0 ? (
                <p className="art-sidebar-empty">找不到符合「{query}」的神器。</p>
              ) : sortBy === "tier" ? (
                <div className="art-tier-groups">
                  {ARTIFACT_TIERS.map((tier: ArtifactTier) => {
                    const group = filteredArtifacts.filter((a) => a.tier === tier);
                    if (group.length === 0) return null;
                    return (
                      <section key={tier} className="art-tier-section" aria-label={`${tier} 級神器`}>
                        <span className={`art-tier-badge is-${tier.toLowerCase()}`}>{tier}</span>
                        <div className="art-icon-grid">
                          {group.map((art) => {
                            const selected = activeArtifact?.id === art.id;
                            return (
                              <button
                                key={art.id}
                                type="button"
                                className={selected ? "art-tile is-selected" : "art-tile"}
                                aria-pressed={selected}
                                title={`${art.name}（${art.tier} 級）`}
                                onClick={() => updateRoute({ mode: "artifact", artifactId: art.id })}
                              >
                                <span className="art-tile-frame">
                                  <ResilientImg
                                    src={`${import.meta.env.BASE_URL}icons/set19/${art.icon}`}
                                    alt={art.name}
                                    draggable={false}
                                  />
                                </span>
                                <span className="art-tile-name">{art.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="art-icon-grid is-flat">
                  {filteredArtifacts.map((art) => {
                    const selected = activeArtifact?.id === art.id;
                    return (
                      <button
                        key={art.id}
                        type="button"
                        className={selected ? "art-tile is-selected" : "art-tile"}
                        aria-pressed={selected}
                        title={`${art.name}（${art.tier} 級）`}
                        onClick={() => updateRoute({ mode: "artifact", artifactId: art.id })}
                      >
                        <span className="art-tile-frame">
                          <ResilientImg
                            src={`${import.meta.env.BASE_URL}icons/set19/${art.icon}`}
                            alt={art.name}
                            draggable={false}
                          />
                          <span className={`art-mini-tier is-${art.tier.toLowerCase()}`}>{art.tier}</span>
                        </span>
                        <span className="art-tile-name">{art.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="art-cost-filters" role="group" aria-label="按費用篩選英雄">
                <button
                  type="button"
                  className={costFilter === null ? "is-on" : ""}
                  onClick={() => setCostFilter(null)}
                >
                  全部
                </button>
                {HERO_COSTS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={costFilter === c ? "is-on" : ""}
                    onClick={() => setCostFilter((cur) => (cur === c ? null : c))}
                  >
                    {c}費
                  </button>
                ))}
              </div>
              {filteredHeroes.length === 0 ? (
                <p className="art-sidebar-empty">找不到符合條件的適配英雄。</p>
              ) : (
                <div className="art-hero-grid">
                  {filteredHeroes.map((entry) => {
                    const selected = activeHero?.champion.id === entry.champion.id;
                    return (
                      <button
                        key={entry.champion.id}
                        type="button"
                        className={selected ? "art-hero-tile is-selected" : "art-hero-tile"}
                        aria-pressed={selected}
                        onClick={() => updateRoute({ mode: "champion", championId: entry.champion.id })}
                      >
                        <span className="art-hero-tile-av" data-cost={entry.champion.cost}>
                          <Portrait icon={entry.champion.icon} name={entry.champion.name} />
                          <span className="art-hero-count">{entry.matches.length}</span>
                        </span>
                        <span className="art-tile-name">{entry.champion.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </aside>

        {/* RIGHT DETAIL PANEL */}
        <section className="art-detail" aria-live="polite">
          {mode === "artifact" && activeArtifact ? (
            <>
              <header className="art-detail-head">
                <div className="art-detail-identity">
                  <span className="art-detail-icon">
                    <ResilientImg
                      src={`${import.meta.env.BASE_URL}icons/set19/${activeArtifact.icon}`}
                      alt={activeArtifact.name}
                      loading="eager"
                    />
                  </span>
                  <div className="art-detail-copy">
                    <div className="art-detail-title-row">
                      <h2>{activeArtifact.name}</h2>
                      <span className="art-role-pill">適配英雄</span>
                    </div>
                    <p className="art-detail-desc">{activeArtifact.shortDesc}</p>
                    {activeArtifact.stats.length > 0 && (
                      <div className="art-detail-stats-row">
                        {activeArtifact.stats.map((s) => (
                          <span key={s} className="art-stat-chip">{s}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="art-detail-metrics">
                  <span className="art-metric-scope">{selectedComp ? selectedComp.comp.name : "全局"}</span>
                  <span className={`art-tier-badge is-${activeArtifact.tier.toLowerCase()}`}>
                    {activeArtifact.tier}
                  </span>
                  {activeArtifact.hasLiveStats && activeArtifact.delta !== null ? (
                    <>
                      <span className="art-metric-delta">
                        名次差 <strong className={deltaClass(activeArtifact.delta)}>{formatDelta(activeArtifact.delta)}</strong>
                      </span>
                      <span className="art-metric-samples">{formatInt(activeArtifact.games)} 樣本</span>
                    </>
                  ) : (
                    <span className="art-metric-curated">{state.guides.patch} 攻略推薦</span>
                  )}
                </div>
              </header>

              {selectedComp && (
                <div className="art-comp-banner">
                  <span>
                    已篩選陣容：<strong>{selectedComp.comp.name}</strong>（僅顯示該陣容棋盤上的適配英雄）
                  </span>
                  <button type="button" className="quick-chip is-clear" onClick={() => updateRoute({ compId: "" })}>
                    顯示全局適配
                  </button>
                </div>
              )}

              {scopedHolders.length === 0 ? (
                <div className="art-empty-box">
                  <p>
                    目前陣容 <strong>{selectedComp?.comp.name}</strong> 棋盤上沒有「{activeArtifact.name}」的推薦攜帶者。
                  </p>
                  <button type="button" className="theme-toggle" onClick={() => updateRoute({ compId: "" })}>
                    切回全局檢視所有適配英雄
                  </button>
                </div>
              ) : (
                <>
                  {/* TOP 3 SPLASH HERO CARDS */}
                  <div className="art-top3-grid">
                    {top3Holders.map((holder, idx) => (
                      <article
                        key={holder.championId}
                        className={idx === 0 ? "art-spotlight-card is-top1" : "art-spotlight-card"}
                      >
                        <div className="art-spotlight-visual">
                          {holder.splashUrl ? (
                            <ResilientImg
                              className="art-spotlight-splash"
                              src={holder.splashUrl}
                              alt={holder.championName}
                              loading={idx === 0 ? "eager" : "lazy"}
                            />
                          ) : (
                            <div className="art-spotlight-fallback">
                              <Portrait icon={holder.icon} name={holder.championName} />
                            </div>
                          )}
                          <div className="art-spotlight-scrim" />
                          <div className="art-spotlight-rank-row">
                            <span className="art-rank-num">0{idx + 1}</span>
                            <span
                              className={
                                holder.priority === "優先考慮"
                                  ? "art-priority-pill is-primary"
                                  : "art-priority-pill"
                              }
                            >
                              {holder.priority}
                            </span>
                            <span className="art-cost-dot" data-cost={holder.cost}>
                              {holder.cost}費
                            </span>
                          </div>
                          <div className="art-spotlight-bottom">
                            <h3>{holder.championName}</h3>
                            <div className="art-build-strip" aria-label="推薦三件套">
                              <PairItemBadge
                                artifact={{
                                  name: activeArtifact.name,
                                  icon: activeArtifact.icon,
                                  stats: activeArtifact.stats,
                                  shortDesc: activeArtifact.shortDesc,
                                }}
                              />
                              {holder.pairItems.map((pi, pIdx) => (
                                <PairItemBadge key={`${pi.name}-${pIdx}`} item={pi} />
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="art-spotlight-foot">
                          {holder.hasLiveStats && holder.delta !== null && holder.avgPlacement !== null ? (
                            <dl className="art-card-kpis">
                              <div>
                                <dt>名次差</dt>
                                <dd className={deltaClass(holder.delta)}>{formatDelta(holder.delta)}</dd>
                              </div>
                              <div>
                                <dt>均名</dt>
                                <dd>{formatPlace(holder.avgPlacement)}</dd>
                              </div>
                              <div>
                                <dt>樣本</dt>
                                <dd>{formatInt(holder.games)}</dd>
                              </div>
                            </dl>
                          ) : (
                            <p className="art-card-note">{holder.note}</p>
                          )}

                          <div className="art-card-cta-row">
                            <button
                              type="button"
                              className="art-card-cta"
                              onClick={() =>
                                updateRoute({ mode: "champion", championId: holder.championId })
                              }
                            >
                              查看適配神器 ↗
                            </button>
                            <a
                              className="art-card-champ-link"
                              href={formatHash({ name: "champion", id: holder.championId })}
                              title={`前往 ${holder.championName} 英雄詳情頁`}
                            >
                              詳情
                            </a>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>

                  <p className="art-table-caption">
                    TW2・NA1 實測達 {MIN_ARTIFACT_SAMPLE} 場自動顯示真實均名與名次差（名次差為負更好）；樣本累積期間標示 {state.guides.patch} 攻略推薦。
                  </p>

                  {/* SECONDARY CARRY TABLE */}
                  {restHolders.length > 0 && (
                    <div className="art-table-wrap">
                      <table className="art-carry-table">
                        <thead>
                          <tr>
                            <th scope="col">攜帶者</th>
                            <th scope="col">樣本 / 定位</th>
                            <th scope="col">均名</th>
                            <th scope="col">名次差</th>
                            <th scope="col">常配</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleRestHolders.map((holder) => (
                            <tr key={holder.championId}>
                              <td>
                                <div className="art-table-hero">
                                  <a
                                    className="art-table-av"
                                    data-cost={holder.cost}
                                    href={formatHash({ name: "champion", id: holder.championId })}
                                  >
                                    <Portrait icon={holder.icon} name={holder.championName} />
                                  </a>
                                  <div className="art-table-hero-copy">
                                    <button
                                      type="button"
                                      className="art-table-hero-btn"
                                      onClick={() =>
                                        updateRoute({ mode: "champion", championId: holder.championId })
                                      }
                                    >
                                      <strong>{holder.championName}</strong>
                                    </button>
                                    <small>{holder.priority} · {holder.note}</small>
                                  </div>
                                </div>
                              </td>
                              <td className="art-num-cell">
                                {holder.hasLiveStats ? formatInt(holder.games) : <span className="art-curated-tag">攻略推薦</span>}
                              </td>
                              <td className="art-num-cell">
                                {holder.avgPlacement !== null ? formatPlace(holder.avgPlacement) : "—"}
                              </td>
                              <td className="art-num-cell">
                                {holder.delta !== null ? (
                                  <strong className={deltaClass(holder.delta)}>{formatDelta(holder.delta)}</strong>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td>
                                <div className="art-table-pairs">
                                  {holder.pairItems.map((pi, pIdx) => (
                                    <PairItemBadge key={`${pi.name}-${pIdx}`} item={pi} />
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {restHolders.length > 3 && (
                        <button
                          type="button"
                          className="art-more-toggle"
                          onClick={() => setShowAllRows((open) => !open)}
                        >
                          {showAllRows ? "▾ 收起更多搭配" : `▸ 更多搭配 · ${hiddenRestCount}`}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          ) : mode === "champion" && activeHero ? (
            <>
              <header className="art-detail-head">
                <div className="art-detail-identity">
                  <span className="art-hero-head-av" data-cost={activeHero.champion.cost}>
                    <Portrait icon={activeHero.champion.icon} name={activeHero.champion.name} />
                  </span>
                  <div className="art-detail-copy">
                    <div className="art-detail-title-row">
                      <h2>{activeHero.champion.name}</h2>
                      <span className="art-role-pill">適配神器</span>
                      <span className="art-cost-dot" data-cost={activeHero.champion.cost}>
                        {activeHero.champion.cost} 費
                      </span>
                    </div>
                    <p className="art-detail-desc">
                      {activeHero.champion.traits.join(" · ")} · 共收錄 {activeHero.matches.length} 件適配奧恩神器
                    </p>
                  </div>
                </div>

                <div className="art-detail-metrics">
                  <a
                    className="theme-toggle"
                    href={formatHash({ name: "champion", id: activeHero.champion.id })}
                  >
                    前往英雄詳情頁 →
                  </a>
                </div>
              </header>

              <div className="art-reverse-top3">
                {activeHero.matches.slice(0, 3).map((m, idx) => (
                  <article
                    key={m.artifactId}
                    className={idx === 0 ? "art-rev-card is-top1" : "art-rev-card"}
                  >
                    <div className="art-rev-head">
                      <span className="art-rank-num">0{idx + 1}</span>
                      <span
                        className={
                          m.priority === "優先考慮" ? "art-priority-pill is-primary" : "art-priority-pill"
                        }
                      >
                        {m.priority}
                      </span>
                      <span className={`art-tier-badge is-${m.artifactTier.toLowerCase()}`}>
                        {m.artifactTier}
                      </span>
                    </div>

                    <div className="art-rev-main">
                      <span className="art-rev-icon">
                        <ResilientImg
                          src={`${import.meta.env.BASE_URL}icons/set19/${m.artifactIcon}`}
                          alt={m.artifactName}
                        />
                      </span>
                      <div>
                        <h3>{m.artifactName}</h3>
                        {m.artifactStats.length > 0 && (
                          <small>{m.artifactStats.join(" · ")}</small>
                        )}
                      </div>
                    </div>

                    <p className="art-card-note">{m.note}</p>

                    <div className="art-rev-build">
                      <span className="art-rev-label">推薦搭配</span>
                      <div className="art-table-pairs">
                        <PairItemBadge
                          artifact={{
                            name: m.artifactName,
                            icon: m.artifactIcon,
                            stats: m.artifactStats,
                            shortDesc: m.artifactShortDesc,
                          }}
                        />
                        {m.pairItems.map((pi, pIdx) => (
                          <PairItemBadge key={`${pi.name}-${pIdx}`} item={pi} />
                        ))}
                      </div>
                    </div>

                    {m.hasLiveStats && m.delta !== null && m.avgPlacement !== null && (
                      <dl className="art-card-kpis">
                        <div>
                          <dt>名次差</dt>
                          <dd className={deltaClass(m.delta)}>{formatDelta(m.delta)}</dd>
                        </div>
                        <div>
                          <dt>均名</dt>
                          <dd>{formatPlace(m.avgPlacement)}</dd>
                        </div>
                        <div>
                          <dt>樣本</dt>
                          <dd>{formatInt(m.games)}</dd>
                        </div>
                      </dl>
                    )}

                    <button
                      type="button"
                      className="art-card-cta"
                      onClick={() => updateRoute({ mode: "artifact", artifactId: m.artifactId })}
                    >
                      查看此神器適配榜 ↗
                    </button>
                  </article>
                ))}
              </div>

              {activeHero.matches.length > 3 && (
                <div className="art-table-wrap">
                  <table className="art-carry-table">
                    <thead>
                      <tr>
                        <th scope="col">神器</th>
                        <th scope="col">強度</th>
                        <th scope="col">定位 / 樣本</th>
                        <th scope="col">名次差</th>
                        <th scope="col">常配</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeHero.matches.slice(3).map((m) => (
                        <tr key={m.artifactId}>
                          <td>
                            <button
                              type="button"
                              className="art-rev-row-btn"
                              onClick={() => updateRoute({ mode: "artifact", artifactId: m.artifactId })}
                            >
                              <ResilientImg
                                src={`${import.meta.env.BASE_URL}icons/set19/${m.artifactIcon}`}
                                alt=""
                              />
                              <div>
                                <strong>{m.artifactName}</strong>
                                <small>{m.note}</small>
                              </div>
                            </button>
                          </td>
                          <td>
                            <span className={`art-tier-badge is-${m.artifactTier.toLowerCase()}`}>
                              {m.artifactTier}
                            </span>
                          </td>
                          <td className="art-num-cell">
                            {m.hasLiveStats ? formatInt(m.games) : <span className="art-curated-tag">{m.priority}</span>}
                          </td>
                          <td className="art-num-cell">
                            {m.delta !== null ? (
                              <strong className={deltaClass(m.delta)}>{formatDelta(m.delta)}</strong>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td>
                            <div className="art-table-pairs">
                              {m.pairItems.map((pi, pIdx) => (
                                <PairItemBadge key={`${pi.name}-${pIdx}`} item={pi} />
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p className="empty">請從左側選擇神器或英雄。</p>
          )}
        </section>
      </div>
    </main>
  );
}
