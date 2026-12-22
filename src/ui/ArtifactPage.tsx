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
  type HolderPriority,
  type ResolvedPairItem,
} from "../domain/artifacts";
import {
  loadArtifactGuides,
  loadArtifactStats,
  loadReference,
  peekArtifactGuides,
  peekArtifactStats,
  peekReference,
} from "../domain/dataCache";
import { formatInt, formatPlace } from "../domain/format";
import type { ReferenceData } from "../domain/reference";
import type { ViewComp } from "../domain/view";
import { formatHash, readStoredFilter, type Route } from "../state";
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
    }
  | { status: "error"; message: string };

const HERO_COSTS = [1, 2, 3, 4, 5, 7] as const;

const PRIORITY_LABEL: Record<HolderPriority, string> = {
  優先考慮: "核心必拿",
  可選: "順風可配",
  備選: "過渡備選",
};

const PRIORITY_CLASS: Record<HolderPriority, string> = {
  優先考慮: "is-core",
  可選: "is-flex",
  備選: "is-alt",
};

const TIER_HINT: Record<ArtifactTier, string> = {
  S: "版本首選",
  A: "強力上分",
  B: "情境好用",
  C: "特化搭配",
};

function formatDelta(delta: number): string {
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(2)}`;
}

function deltaClass(delta: number): string {
  if (delta <= -0.15) return "is-good";
  if (delta >= 0.15) return "is-bad";
  return "is-neutral";
}

function ItemChipWithTooltip({
  item,
  artifact,
}: {
  item?: ResolvedPairItem;
  artifact?: { name: string; icon: string; stats: string[]; shortDesc: string };
}) {
  const name = artifact ? artifact.name : item?.name ?? "";
  const icon = artifact ? artifact.icon : item?.icon ?? null;
  const stats = artifact ? artifact.stats : item?.refItem?.stats ?? [];
  const effect = artifact ? artifact.shortDesc : item?.refItem?.effect ?? "";
  const isArtifact = Boolean(artifact);

  return (
    <span
      className={isArtifact ? "art-item-pill is-artifact" : "art-item-pill"}
      tabIndex={0}
      aria-label={name}
    >
      {icon ? (
        <ResilientImg src={`${import.meta.env.BASE_URL}icons/set19/${icon}`} alt={name} />
      ) : (
        <span className="art-item-fallback">{name.slice(0, 1)}</span>
      )}
      <span className="art-item-tip" role="tooltip">
        <strong>{name}</strong>
        {stats.length > 0 && <span className="art-item-tip-stats">{stats.join(" · ")}</span>}
        {effect && <span className="art-item-tip-desc">{effect}</span>}
      </span>
    </span>
  );
}

function findRelatedComps(championId: string, ranked: ViewComp[] | null): ViewComp[] {
  if (!ranked) return [];
  const carryMatches: ViewComp[] = [];
  const boardMatches: ViewComp[] = [];
  for (const v of ranked) {
    if (v.comp.carry.id === championId) {
      carryMatches.push(v);
    } else if (v.comp.board.some((u) => u.id === championId)) {
      boardMatches.push(v);
    }
  }
  return [...carryMatches, ...boardMatches].slice(0, 2);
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
    const stats = peekArtifactStats();
    if (ref && guides) {
      return { status: "ready", ref, guides, stats };
    }
    return { status: "loading" };
  });

  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<"all" | ArtifactTier>("all");
  const [heroCostFilter, setHeroCostFilter] = useState<number | null>(null);
  const [compMenuOpen, setCompMenuOpen] = useState(false);
  const [compSearch, setCompSearch] = useState("");
  const [showAllHolders, setShowAllHolders] = useState(false);
  const compMenuRef = useRef<HTMLDivElement>(null);
  const workbenchRef = useRef<HTMLElement>(null);
  const activeFilter = readStoredFilter();

  useEffect(() => {
    const cachedRef = peekReference();
    const cachedGuides = peekArtifactGuides();
    if (cachedRef && cachedGuides) return;

    let alive = true;
    Promise.all([
      loadReference(),
      loadArtifactGuides(),
      loadArtifactStats().catch(() => null),
    ])
      .then(([ref, guides, stats]) => {
        if (!alive) return;
        setState({ status: "ready", ref, guides, stats });
      })
      .catch(() => {
        if (alive) setState({ status: "error", message: "讀不到神器適配資料，請稍後重試。" });
      });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setShowAllHolders(false);
  }, [selectedArtifactId, selectedChampionId, selectedCompId, mode]);

  useEffect(() => {
    if (!compMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (compMenuRef.current && !compMenuRef.current.contains(event.target as Node)) {
        setCompMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCompMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [compMenuOpen]);

  const catalog = useMemo(() => {
    if (state.status !== "ready") return [] as ArtifactView[];
    return buildArtifactCatalog(state.guides, state.stats, state.ref, {});
  }, [state]);

  const heroIndex = useMemo(() => {
    if (state.status !== "ready") return [];
    return buildHeroArtifactIndex(catalog, state.ref, {});
  }, [catalog, state]);

  const selectedComp = useMemo(() => {
    if (!selectedCompId || !ranked) return null;
    return ranked.find((v) => v.comp.id === selectedCompId) ?? null;
  }, [selectedCompId, ranked]);

  const filteredCompOptions = useMemo(() => {
    if (!ranked) return [];
    const needle = compSearch.trim().toLocaleLowerCase("zh-Hant");
    const list = needle
      ? ranked.filter(
          (v) =>
            v.comp.name.toLocaleLowerCase("zh-Hant").includes(needle) ||
            v.comp.carry.name.toLocaleLowerCase("zh-Hant").includes(needle) ||
            v.comp.board.some((u) => u.name.toLocaleLowerCase("zh-Hant").includes(needle)),
        )
      : ranked;
    return list.slice(0, 24);
  }, [ranked, compSearch]);

  const filteredArtifacts = useMemo(() => {
    return catalog.filter((art) => {
      if (tierFilter !== "all" && art.tier !== tierFilter) return false;
      return matchesArtifactSearch(art, query);
    });
  }, [catalog, tierFilter, query]);

  const artifactsByTier = useMemo(() => {
    const groups = new Map<ArtifactTier, ArtifactView[]>();
    for (const tier of ARTIFACT_TIERS) groups.set(tier, []);
    for (const art of filteredArtifacts) {
      groups.get(art.tier)?.push(art);
    }
    return groups;
  }, [filteredArtifacts]);

  const filteredHeroes = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("zh-Hant");
    const compUnitIds = selectedComp
      ? new Set([selectedComp.comp.carry.id, ...selectedComp.comp.board.map((u) => u.id)])
      : null;
    return heroIndex.filter((entry) => {
      if (heroCostFilter !== null && entry.champion.cost !== heroCostFilter) return false;
      if (compUnitIds && !compUnitIds.has(entry.champion.id)) return false;
      if (!needle) return true;
      return (
        entry.champion.name.toLocaleLowerCase("zh-Hant").includes(needle) ||
        entry.champion.traits.some((t) => t.toLocaleLowerCase("zh-Hant").includes(needle)) ||
        entry.matches.some((m) => m.artifactName.toLocaleLowerCase("zh-Hant").includes(needle))
      );
    });
  }, [heroIndex, heroCostFilter, selectedComp, query]);

  const activeArtifact = useMemo(() => {
    if (catalog.length === 0) return null;
    if (selectedArtifactId) {
      const exact = catalog.find((a) => a.id === selectedArtifactId);
      if (exact) return exact;
    }
    return (
      catalog.find((a) => a.id === "DA_Artifact_GamblersBlade") ??
      filteredArtifacts[0] ??
      catalog[0] ??
      null
    );
  }, [catalog, selectedArtifactId, filteredArtifacts]);

  const activeHero = useMemo(() => {
    if (heroIndex.length === 0) return null;
    if (selectedChampionId) {
      const exact = heroIndex.find((h) => h.champion.id === selectedChampionId);
      if (exact) return exact;
    }
    return filteredHeroes[0] ?? heroIndex[0] ?? null;
  }, [heroIndex, selectedChampionId, filteredHeroes]);

  const compMatchCounts = useMemo(() => {
    const map = new Map<string, number>();
    if (!selectedComp) return map;
    for (const art of catalog) {
      map.set(art.id, filterHoldersByComp(art.holders, selectedComp.comp).length);
    }
    return map;
  }, [catalog, selectedComp]);

  const visibleHolders = useMemo<ArtifactHolderView[]>(() => {
    if (!activeArtifact) return [];
    return filterHoldersByComp(activeArtifact.holders, selectedComp?.comp ?? null);
  }, [activeArtifact, selectedComp]);

  const displayedHolders = useMemo(() => {
    if (showAllHolders || visibleHolders.length <= 6) return visibleHolders;
    return visibleHolders.slice(0, 6);
  }, [visibleHolders, showAllHolders]);

  const goArtifact = (artifactId: string) => {
    onNavigate({
      name: "artifacts",
      mode: "artifact",
      artifactId,
      compId: selectedCompId || undefined,
    });
  };

  const goChampionMode = (championId: string) => {
    onNavigate({
      name: "artifacts",
      mode: "champion",
      championId,
      compId: selectedCompId || undefined,
    });
  };

  const setScopeComp = (compId: string) => {
    setCompMenuOpen(false);
    setCompSearch("");
    onNavigate({
      name: "artifacts",
      mode,
      artifactId: mode === "artifact" ? activeArtifact?.id : undefined,
      championId: mode === "champion" ? activeHero?.champion.id : undefined,
      compId: compId || undefined,
    });
  };

  if (state.status === "loading") {
    return <PageSkeleton label="正在載入神器適配表" />;
  }

  if (state.status === "error") {
    return (
      <main className="art-page">
        <p className="empty">{state.message}</p>
      </main>
    );
  }

  const patchLabel = state.guides.patch || "19.2b";
  const liveBoards = state.stats?.totalBoards ?? 0;

  return (
    <main className="art-page">
      {/* Hades Minimal Editorial Hero */}
      <section className="home-hero art-hero">
        <h1>神器適配速查。</h1>
        <div className="hero-chips">
          <span>{patchLabel} · 全 {catalog.length} 件神器</span>
          <span>支援別名反查（金身／火炮／賭徒）</span>
          <span>
            {liveBoards > 0
              ? `TW2 · NA1 實測已收錄 ${formatInt(liveBoards)} 盤`
              : `攻略推薦基準 · 實測滿 ${MIN_ARTIFACT_SAMPLE} 場自動顯示均名差`}
          </span>
        </div>
      </section>

      {/* Hades Signature Floating Glass Tier Window */}
      <section className="tier-window art-tier-window" aria-label="神器強度分級與檢索視窗">
        <div className="window-bar art-window-bar">
          <div className="window-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>

          <div className="art-mode-pills" role="tablist" aria-label="檢視維度">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "artifact"}
              className={mode === "artifact" ? "is-on" : ""}
              onClick={() =>
                onNavigate({
                  name: "artifacts",
                  mode: "artifact",
                  artifactId: activeArtifact?.id,
                  compId: selectedCompId || undefined,
                })
              }
            >
              按神器查英雄
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "champion"}
              className={mode === "champion" ? "is-on" : ""}
              onClick={() =>
                onNavigate({
                  name: "artifacts",
                  mode: "champion",
                  championId: activeHero?.champion.id,
                  compId: selectedCompId || undefined,
                })
              }
            >
              按英雄查神器
            </button>
          </div>

          {mode === "artifact" ? (
            <div className="art-filter-pills" role="group" aria-label="依強度篩選">
              <button
                type="button"
                className={tierFilter === "all" ? "is-on" : ""}
                onClick={() => setTierFilter("all")}
              >
                全部
              </button>
              {ARTIFACT_TIERS.map((tier) => (
                <button
                  key={tier}
                  type="button"
                  className={tierFilter === tier ? `is-on is-${tier.toLowerCase()}` : ""}
                  onClick={() => setTierFilter(tier)}
                >
                  {tier}
                </button>
              ))}
            </div>
          ) : (
            <div className="art-filter-pills" role="group" aria-label="依英雄費用篩選">
              <button
                type="button"
                className={heroCostFilter === null ? "is-on" : ""}
                onClick={() => setHeroCostFilter(null)}
              >
                全部
              </button>
              {HERO_COSTS.map((cost) => (
                <button
                  key={cost}
                  type="button"
                  className={heroCostFilter === cost ? "is-on" : ""}
                  onClick={() => setHeroCostFilter(cost)}
                >
                  {cost}費
                </button>
              ))}
            </div>
          )}

          <div className="art-bar-right">
            <input
              type="search"
              className="ref-search art-bar-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={mode === "artifact" ? "搜神器、別名（金身／賭徒）或英雄…" : "搜英雄名、羈絆或神器…"}
              aria-label={mode === "artifact" ? "搜尋神器或英雄" : "搜尋英雄或神器"}
            />

            <div className="art-comp-picker" ref={compMenuRef}>
              <button
                type="button"
                className={selectedComp ? "art-comp-btn is-active" : "art-comp-btn"}
                aria-expanded={compMenuOpen}
                aria-haspopup="listbox"
                onClick={() => setCompMenuOpen((open) => !open)}
              >
                <span>{selectedComp ? selectedComp.comp.name : "陣容對照"}</span>
                <span className="art-caret" aria-hidden="true">
                  ▾
                </span>
              </button>

              {selectedComp && (
                <button
                  type="button"
                  className="art-comp-reset"
                  aria-label="清除陣容篩選"
                  onClick={() => setScopeComp("")}
                >
                  ×
                </button>
              )}

              {compMenuOpen && (
                <div className="art-comp-popover" role="dialog" aria-label="選擇對照陣容">
                  <input
                    type="search"
                    className="art-comp-search"
                    value={compSearch}
                    onChange={(e) => setCompSearch(e.target.value)}
                    placeholder="搜尋排行陣容或核心英雄…"
                    autoFocus
                  />
                  <ul className="art-comp-list" role="listbox">
                    <li>
                      <button
                        type="button"
                        className={!selectedComp ? "art-comp-opt is-picked" : "art-comp-opt"}
                        onClick={() => setScopeComp("")}
                      >
                        <span className="art-comp-opt-name">顯示全局所有適配</span>
                        <small>不限陣容</small>
                      </button>
                    </li>
                    {filteredCompOptions.map((v) => (
                      <li key={v.comp.id}>
                        <button
                          type="button"
                          className={
                            selectedComp?.comp.id === v.comp.id ? "art-comp-opt is-picked" : "art-comp-opt"
                          }
                          onClick={() => setScopeComp(v.comp.id)}
                        >
                          <span
                            className="art-comp-opt-av"
                            data-cost={v.comp.board.find((u) => u.id === v.comp.carry.id)?.cost}
                          >
                            <Portrait icon={v.comp.carry.icon} name={v.comp.carry.name} />
                          </span>
                          <span className="art-comp-opt-name">{v.comp.name}</span>
                          <span className={`art-tier-tag is-${v.tier.toLowerCase()}`}>{v.tier}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Horizontal Tier Lanes (Artifact Mode) OR Horizontal Hero Strip (Champion Mode) */}
        {mode === "artifact" ? (
          <div className="art-tier-lanes">
            {filteredArtifacts.length === 0 ? (
              <p className="art-lane-empty">找不到符合「{query}」的神器或適配英雄。</p>
            ) : (
              ARTIFACT_TIERS.map((tier) => {
                const list = artifactsByTier.get(tier) ?? [];
                if (list.length === 0) return null;
                return (
                  <div key={tier} className="art-lane">
                    <div className={`art-lane-label is-${tier.toLowerCase()}`}>
                      <strong>{tier}</strong>
                      <small>{TIER_HINT[tier]}</small>
                    </div>
                    <div className="art-lane-pills">
                      {list.map((art) => {
                        const isSelected = activeArtifact?.id === art.id;
                        const compMatches = selectedComp ? compMatchCounts.get(art.id) ?? 0 : null;
                        const isDimmed = selectedComp !== null && compMatches === 0;
                        return (
                          <button
                            key={art.id}
                            type="button"
                            className={`art-pill${isSelected ? " is-selected" : ""}${isDimmed ? " is-dimmed" : ""}`}
                            aria-pressed={isSelected}
                            onClick={() => goArtifact(art.id)}
                          >
                            <span className="art-pill-icon">
                              <ResilientImg
                                src={`${import.meta.env.BASE_URL}icons/set19/${art.icon}`}
                                alt=""
                              />
                            </span>
                            <span className="art-pill-name">{art.name}</span>
                            {compMatches !== null && compMatches > 0 && (
                              <span className="art-pill-hit" title={`陣容中有 ${compMatches} 隻適配英雄`}>
                                {compMatches}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="art-hero-ribbon">
            {filteredHeroes.length === 0 ? (
              <p className="art-lane-empty">目前篩選下找不到符合的英雄。</p>
            ) : (
              filteredHeroes.map((entry) => {
                const isSelected = activeHero?.champion.id === entry.champion.id;
                return (
                  <button
                    key={entry.champion.id}
                    type="button"
                    className={isSelected ? "art-hero-pill is-selected" : "art-hero-pill"}
                    aria-pressed={isSelected}
                    onClick={() => goChampionMode(entry.champion.id)}
                  >
                    <span className="art-hero-pill-av" data-cost={entry.champion.cost}>
                      <Portrait icon={entry.champion.icon} name={entry.champion.name} />
                    </span>
                    <span className="art-hero-pill-name">{entry.champion.name}</span>
                    <span className="art-hero-pill-cnt">{entry.matches.length}</span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* Hades Original Horizontal Synergy Workbench */}
      {mode === "artifact" && activeArtifact && (
        <section ref={workbenchRef} className="art-workbench" aria-label={`${activeArtifact.name} 適配詳情`}>
          <header className="art-wb-head">
            <div className="art-wb-identity">
              <span className="art-wb-icon">
                <ResilientImg
                  src={`${import.meta.env.BASE_URL}icons/set19/${activeArtifact.icon}`}
                  alt={activeArtifact.name}
                />
              </span>
              <div className="art-wb-copy">
                <div className="art-wb-title-row">
                  <h2>{activeArtifact.name}</h2>
                  <span className={`art-tier-tag is-${activeArtifact.tier.toLowerCase()}`}>
                    {activeArtifact.tier} 級
                  </span>
                  {activeArtifact.aliases.length > 0 && (
                    <span className="art-wb-aliases">
                      俗稱：{activeArtifact.aliases.slice(0, 3).join("、")}
                    </span>
                  )}
                </div>
                <p className="art-wb-desc">{activeArtifact.shortDesc}</p>
                {activeArtifact.stats.length > 0 && (
                  <div className="art-wb-stats">
                    {activeArtifact.stats.map((st) => (
                      <span key={st} className="art-stat-chip">
                        {st}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="art-wb-kpi">
              {activeArtifact.hasLiveStats && activeArtifact.delta !== null ? (
                <>
                  <div className="art-wb-stat">
                    <span>均名</span>
                    <strong>{formatPlace(activeArtifact.avgPlacement!)}</strong>
                  </div>
                  <div className="art-wb-stat">
                    <span>名次差</span>
                    <strong className={deltaClass(activeArtifact.delta)}>
                      {formatDelta(activeArtifact.delta)}
                    </strong>
                  </div>
                  <div className="art-wb-stat">
                    <span>樣本</span>
                    <strong>{formatInt(activeArtifact.games)} 場</strong>
                  </div>
                </>
              ) : (
                <div className="art-wb-badge-col">
                  <span className="art-curated-pill">{patchLabel} 攻略推薦</span>
                  <small>共 {visibleHolders.length} 位推薦攜帶英雄</small>
                </div>
              )}
            </div>
          </header>

          {selectedComp && (
            <div className="art-comp-strip">
              <span>
                陣容對照：<strong>{selectedComp.comp.name}</strong>（僅顯示棋盤上可攜帶此神器的英雄）
              </span>
              <div className="art-comp-strip-actions">
                <a href={formatHash({ name: "comp", id: selectedComp.comp.id, filter: activeFilter })}>
                  查看陣容攻略 →
                </a>
                <button type="button" onClick={() => setScopeComp("")}>
                  檢視全部英雄
                </button>
              </div>
            </div>
          )}

          {visibleHolders.length === 0 ? (
            <div className="art-wb-empty">
              <p>
                目前對照陣容「{selectedComp?.comp.name}」的棋盤英雄並未收錄為「{activeArtifact.name}」主力攜帶者。
              </p>
              <button type="button" className="art-reset-btn" onClick={() => setScopeComp("")}>
                恢復顯示全部適配英雄
              </button>
            </div>
          ) : (
            <>
              <div className="art-synergy-list" role="list" aria-label="適配英雄清單">
                {displayedHolders.map((holder, idx) => {
                  const related = findRelatedComps(holder.championId, ranked);
                  return (
                    <article
                      key={holder.championId}
                      role="listitem"
                      className={`art-synergy-row ${PRIORITY_CLASS[holder.priority]}${idx === 0 ? " is-lead" : ""}`}
                    >
                      {/* 1. Hades Round Portrait + Identity */}
                      <div className="art-row-hero">
                        <a
                          className="art-row-avatar-link"
                          href={formatHash({ name: "champion", id: holder.championId })}
                        >
                          <span className="art-row-avatar" data-cost={holder.cost}>
                            <Portrait icon={holder.icon} name={holder.championName} />
                          </span>
                        </a>
                        <div className="art-row-hero-copy">
                          <div className="art-row-hero-head">
                            <a
                              className="art-row-name"
                              href={formatHash({ name: "champion", id: holder.championId })}
                            >
                              {holder.championName}
                            </a>
                            <span className={`art-prio-pill ${PRIORITY_CLASS[holder.priority]}`}>
                              {PRIORITY_LABEL[holder.priority]}
                            </span>
                          </div>
                          <p className="art-row-traits">
                            {holder.cost} 費 · {holder.traits.join(" · ")}
                          </p>
                        </div>
                      </div>

                      {/* 2. Recommended 3-Item Strip */}
                      <div className="art-row-build" aria-label="推薦三件套">
                        <span className="art-row-label">推薦三件套</span>
                        <div className="art-build-icons">
                          <ItemChipWithTooltip
                            artifact={{
                              name: activeArtifact.name,
                              icon: activeArtifact.icon,
                              stats: activeArtifact.stats,
                              shortDesc: activeArtifact.shortDesc,
                            }}
                          />
                          <span className="art-plus" aria-hidden="true">
                            +
                          </span>
                          {holder.pairItems.map((pi, pIdx) => (
                            <ItemChipWithTooltip key={`${pi.name}-${pIdx}`} item={pi} />
                          ))}
                        </div>
                      </div>

                      {/* 3. Tactical Note + Live Meta Comp Cross-Links */}
                      <div className="art-row-context">
                        <p className="art-row-note">{holder.note}</p>
                        {related.length > 0 && (
                          <div className="art-row-comps">
                            <span className="art-row-comps-label">常見陣容</span>
                            {related.map((v) => (
                              <a
                                key={v.comp.id}
                                className="art-comp-chip"
                                href={formatHash({ name: "comp", id: v.comp.id, filter: activeFilter })}
                              >
                                <span className={`art-mini-tier is-${v.tier.toLowerCase()}`}>{v.tier}</span>
                                <span>{v.comp.name}</span>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* 4. Metrics + Direct Actions */}
                      <div className="art-row-end">
                        {holder.hasLiveStats && holder.delta !== null ? (
                          <div className="art-row-metrics">
                            <strong className={deltaClass(holder.delta)}>{formatDelta(holder.delta)}</strong>
                            <small>
                              均名 {formatPlace(holder.avgPlacement!)} · {formatInt(holder.games)} 場
                            </small>
                          </div>
                        ) : (
                          <span className="art-row-source">攻略推薦</span>
                        )}
                        <div className="art-row-actions">
                          <button
                            type="button"
                            className="art-row-btn"
                            onClick={() => goChampionMode(holder.championId)}
                          >
                            看全部神器
                          </button>
                          <a
                            className="art-row-link"
                            href={formatHash({ name: "champion", id: holder.championId })}
                          >
                            英雄頁 →
                          </a>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {visibleHolders.length > 6 && (
                <button
                  type="button"
                  className="art-expand-btn"
                  onClick={() => setShowAllHolders((v) => !v)}
                >
                  {showAllHolders
                    ? "收合其餘搭配"
                    : `展開其餘 ${visibleHolders.length - 6} 位適配英雄`}
                </button>
              )}
            </>
          )}
        </section>
      )}

      {/* Reverse Mode Workbench: Hero -> Compatible Artifacts */}
      {mode === "champion" && activeHero && (
        <section ref={workbenchRef} className="art-workbench" aria-label={`${activeHero.champion.name} 適配神器`}>
          <header className="art-wb-head">
            <div className="art-wb-identity">
              <span className="art-row-avatar is-lg" data-cost={activeHero.champion.cost}>
                <Portrait icon={activeHero.champion.icon} name={activeHero.champion.name} />
              </span>
              <div className="art-wb-copy">
                <div className="art-wb-title-row">
                  <h2>{activeHero.champion.name}</h2>
                  <span className="art-cost-pill">{activeHero.champion.cost} 費</span>
                  <span className="art-wb-aliases">{activeHero.champion.traits.join(" · ")}</span>
                </div>
                <p className="art-wb-desc">
                  共收錄 {activeHero.matches.length} 件適配神器，按核心優先度與神器強度排序。
                </p>
                {(() => {
                  const related = findRelatedComps(activeHero.champion.id, ranked);
                  if (related.length === 0) return null;
                  return (
                    <div className="art-row-comps is-header">
                      <span className="art-row-comps-label">相關實戰陣容</span>
                      {related.map((v) => (
                        <a
                          key={v.comp.id}
                          className="art-comp-chip"
                          href={formatHash({ name: "comp", id: v.comp.id, filter: activeFilter })}
                        >
                          <span className={`art-mini-tier is-${v.tier.toLowerCase()}`}>{v.tier}</span>
                          <span>{v.comp.name}</span>
                        </a>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="art-wb-kpi">
              <a
                className="art-hero-detail-btn"
                href={formatHash({ name: "champion", id: activeHero.champion.id })}
              >
                前往英雄詳情頁 →
              </a>
            </div>
          </header>

          <div className="art-synergy-list" role="list" aria-label="推薦神器列表">
            {activeHero.matches.map((match, idx) => (
              <article
                key={match.artifactId}
                role="listitem"
                className={`art-synergy-row ${PRIORITY_CLASS[match.priority]}${idx === 0 ? " is-lead" : ""}`}
              >
                <div className="art-row-hero">
                  <button
                    type="button"
                    className="art-row-art-icon-btn"
                    onClick={() => goArtifact(match.artifactId)}
                    aria-label={`檢視 ${match.artifactName}`}
                  >
                    <ResilientImg
                      src={`${import.meta.env.BASE_URL}icons/set19/${match.artifactIcon}`}
                      alt={match.artifactName}
                    />
                  </button>
                  <div className="art-row-hero-copy">
                    <div className="art-row-hero-head">
                      <button
                        type="button"
                        className="art-row-name-btn"
                        onClick={() => goArtifact(match.artifactId)}
                      >
                        {match.artifactName}
                      </button>
                      <span className={`art-tier-tag is-${match.artifactTier.toLowerCase()}`}>
                        {match.artifactTier} 級
                      </span>
                      <span className={`art-prio-pill ${PRIORITY_CLASS[match.priority]}`}>
                        {PRIORITY_LABEL[match.priority]}
                      </span>
                    </div>
                    {match.artifactStats.length > 0 && (
                      <p className="art-row-traits">{match.artifactStats.join(" · ")}</p>
                    )}
                  </div>
                </div>

                <div className="art-row-build" aria-label="推薦三件套">
                  <span className="art-row-label">推薦三件套</span>
                  <div className="art-build-icons">
                    <ItemChipWithTooltip
                      artifact={{
                        name: match.artifactName,
                        icon: match.artifactIcon,
                        stats: match.artifactStats,
                        shortDesc: match.artifactShortDesc,
                      }}
                    />
                    <span className="art-plus" aria-hidden="true">
                      +
                    </span>
                    {match.pairItems.map((pi, pIdx) => (
                      <ItemChipWithTooltip key={`${pi.name}-${pIdx}`} item={pi} />
                    ))}
                  </div>
                </div>

                <div className="art-row-context">
                  <p className="art-row-note">{match.note}</p>
                </div>

                <div className="art-row-end">
                  {match.hasLiveStats && match.delta !== null ? (
                    <div className="art-row-metrics">
                      <strong className={deltaClass(match.delta)}>{formatDelta(match.delta)}</strong>
                      <small>
                        均名 {formatPlace(match.avgPlacement!)} · {formatInt(match.games)} 場
                      </small>
                    </div>
                  ) : (
                    <span className="art-row-source">攻略推薦</span>
                  )}
                  <div className="art-row-actions">
                    <button
                      type="button"
                      className="art-row-btn"
                      onClick={() => goArtifact(match.artifactId)}
                    >
                      檢視此神器 →
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
