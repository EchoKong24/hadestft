import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildArtifactCatalog,
  buildHeroArtifactIndex,
  type ArtifactGuidesDoc,
  type ArtifactStatsDoc,
} from "../domain/artifacts";
import { COLLAB_GROUPS, SONA_NAME } from "../domain/collab";
import type { ChampionDetailEntry } from "../domain/championDetails";
import {
  loadArtifactGuides,
  loadArtifactStats,
  loadChampionDetails,
  loadCuratedGuides,
  loadReference,
  peekArtifactGuides,
  peekArtifactStats,
  peekChampionDetails,
  peekCuratedGuides,
  peekReference,
} from "../domain/dataCache";
import { FORECAST_PATCH, PATCH_19_1C } from "../domain/forecast";
import { formatInt, formatPercent, formatPlace } from "../domain/format";
import { itemLabelMap, resolveItem, type CuratedGuide } from "../domain/liveBoard";
import type { ReferenceChampion, ReferenceData, ReferenceItem } from "../domain/reference";
import { unlockConditionFor } from "../domain/unlocks";
import type { ViewComp } from "../domain/view";
import { formatHash, readStoredFilter } from "../state";
import { CompCard } from "./CompCard";
import { Portrait } from "./Portrait";
import { ResilientImg } from "./ResilientImg";
import { UnlockText } from "./UnlockText";

type LoadState =
  | { status: "loading" }
  | {
      status: "ready";
      ref: ReferenceData;
      details: Record<string, ChampionDetailEntry>;
      guides: CuratedGuide[];
      artifactGuides: ArtifactGuidesDoc | null;
      artifactStats: ArtifactStatsDoc | null;
    }
  | { status: "error"; message: string };

interface BuildSummary {
  key: string;
  items: { name: string; icon: string | null }[];
  sourceLabel: string;
  compId: string | null;
  avgPlacement: number | null;
  top4Rate: number | null;
  games: number;
}

interface TopItemSummary {
  name: string;
  icon: string | null;
  rate: number | null;
  count: number;
  avgPlacement: number | null;
}

function LockSvg() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M5 7V5a3 3 0 1 1 6 0v2h1a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 15H4a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 4 7h1Zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v2Z"
      />
    </svg>
  );
}

function findChampion(champions: readonly ReferenceChampion[], needle: string): ReferenceChampion | undefined {
  const clean = needle.trim();
  if (!clean) return undefined;
  const lower = clean.toLocaleLowerCase("zh-Hant");
  return (
    champions.find((c) => c.id === clean) ??
    champions.find((c) => c.id.toLocaleLowerCase("zh-Hant") === lower) ??
    champions.find((c) => c.name === clean) ??
    champions.find((c) => c.name.toLocaleLowerCase("zh-Hant") === lower)
  );
}

export function ChampionPage({
  championId,
  ranked,
  onTitle,
}: {
  championId: string;
  ranked: ViewComp[] | null;
  onTitle?: (name: string | null) => void;
}) {
  const [state, setState] = useState<LoadState>(() => {
    const ref = peekReference();
    const detailsDoc = peekChampionDetails();
    const guides = peekCuratedGuides();
    const artifactGuides = peekArtifactGuides();
    const artifactStats = peekArtifactStats();
    if (ref && detailsDoc && guides && artifactGuides) {
      return {
        status: "ready",
        ref,
        details: detailsDoc.champions,
        guides,
        artifactGuides,
        artifactStats,
      };
    }
    return { status: "loading" };
  });
  const [heroTab, setHeroTab] = useState<"ability" | "stats">("ability");
  const [mainTab, setMainTab] = useState<"synergy" | "comps">("synergy");
  const [splashFailed, setSplashFailed] = useState(false);
  const [activeTrait, setActiveTrait] = useState("");
  const [switchQuery, setSwitchQuery] = useState("");
  const [switchOpen, setSwitchOpen] = useState(false);
  const switchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cachedRef = peekReference();
    const cachedDetails = peekChampionDetails();
    const cachedGuides = peekCuratedGuides();
    const cachedArtGuides = peekArtifactGuides();
    if (cachedRef && cachedDetails && cachedGuides && cachedArtGuides) return;

    let alive = true;
    Promise.all([
      loadReference(),
      loadChampionDetails().catch(() => null),
      loadCuratedGuides().catch(() => [] as CuratedGuide[]),
      loadArtifactGuides().catch(() => null),
      loadArtifactStats().catch(() => null),
    ])
      .then(([ref, detailsDoc, guides, artifactGuides, artifactStats]) => {
        if (!alive) return;
        setState({
          status: "ready",
          ref,
          details: detailsDoc?.champions ?? {},
          guides,
          artifactGuides,
          artifactStats,
        });
      })
      .catch(() => {
        if (alive) setState({ status: "error", message: "讀不到英雄參考資料。" });
      });
    return () => {
      alive = false;
    };
  }, []);

  const champion = useMemo(
    () => (state.status === "ready" ? findChampion(state.ref.champions, championId) : undefined),
    [state, championId],
  );

  const detail = useMemo(
    () => (state.status === "ready" && champion ? state.details[champion.id] : undefined),
    [state, champion],
  );

  useEffect(() => {
    setSplashFailed(false);
    setHeroTab("ability");
    setMainTab("synergy");
    setSwitchQuery("");
    setSwitchOpen(false);
    setActiveTrait(champion?.traits[0] ?? "");
  }, [champion?.id]);

  useEffect(() => {
    onTitle?.(champion?.name ?? null);
  }, [champion?.name, onTitle]);

  useEffect(() => {
    if (!switchOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (switchRef.current && !switchRef.current.contains(event.target as Node)) {
        setSwitchOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSwitchOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [switchOpen]);

  const itemMap = useMemo(
    () => (state.status === "ready" ? itemLabelMap(state.ref.items) : new Map()),
    [state],
  );

  const refItemByName = useMemo(() => {
    const map = new Map<string, ReferenceItem>();
    if (state.status === "ready") {
      for (const item of state.ref.items) {
        if (!map.has(item.name)) map.set(item.name, item);
      }
    }
    return map;
  }, [state]);

  const traitByName = useMemo(() => {
    const map = new Map<string, ReferenceData["traits"][number]>();
    if (state.status === "ready") {
      for (const trait of state.ref.traits) map.set(trait.name, trait);
    }
    return map;
  }, [state]);

  const champByName = useMemo(() => {
    const map = new Map<string, ReferenceChampion>();
    if (state.status === "ready") {
      for (const c of state.ref.champions) {
        if (!map.has(c.name)) map.set(c.name, c);
      }
    }
    return map;
  }, [state]);

  const unlockInfo = useMemo(() => {
    if (!champion) return undefined;
    if (champion.unlock) {
      return { level: champion.unlockLevel ?? null, condition: champion.unlock };
    }
    return unlockConditionFor({ id: champion.id, name: champion.name }, champion.traits);
  }, [champion]);

  const heroAugment = useMemo(() => {
    if (state.status !== "ready" || !champion) return undefined;
    const targetId = `${champion.id}_HeroAugment`;
    return state.ref.augments.find((aug) => aug.id === targetId);
  }, [state, champion]);

  const patchNotes = useMemo(() => {
    if (!champion) return [];
    return PATCH_19_1C.filter((note) => {
      if (note.unassigned) return false;
      if (note.championIds?.length) return note.championIds.includes(champion.id);
      if (note.champions?.includes(champion.name)) return true;
      if (heroAugment && note.augments?.includes(heroAugment.name)) return true;
      return false;
    });
  }, [champion, heroAugment]);

  const collabMatches = useMemo(() => {
    if (!champion || champion.name === SONA_NAME) return [];
    return COLLAB_GROUPS.filter((group) => group.champions.includes(champion.name));
  }, [champion]);

  const quickSwitchResults = useMemo(() => {
    if (state.status !== "ready") return [];
    const q = switchQuery.trim().toLocaleLowerCase("zh-Hant");
    if (!q) return [];
    return state.ref.champions
      .filter(
        (c) =>
          c.name.toLocaleLowerCase("zh-Hant").includes(q) ||
          c.traits.some((t) => t.toLocaleLowerCase("zh-Hant").includes(q)),
      )
      .slice(0, 8);
  }, [state, switchQuery]);

  const fellowChampions = useMemo(() => {
    if (state.status !== "ready" || !activeTrait) return [];
    return state.ref.champions
      .filter((c) => c.traits.includes(activeTrait))
      .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, "zh-Hant"));
  }, [state, activeTrait]);

  const compatibleArtifacts = useMemo(() => {
    if (state.status !== "ready" || !champion || !state.artifactGuides) return [];
    const catalog = buildArtifactCatalog(state.artifactGuides, state.artifactStats, state.ref, state.details);
    const heroIndex = buildHeroArtifactIndex(catalog, state.ref, state.details);
    const entry = heroIndex.find((h) => h.champion.id === champion.id);
    return entry ? entry.matches.slice(0, 3) : [];
  }, [state, champion]);

  const { carryComps, flexComps, kpi, recommendedBuilds, topItems, teammates } = useMemo(() => {
    if (!champion || !ranked || state.status !== "ready") {
      return {
        carryComps: [] as ViewComp[],
        flexComps: [] as ViewComp[],
        kpi: null as { avgPlacement: number; top4Rate: number; winRate: number; games: number; compCount: number } | null,
        recommendedBuilds: [] as BuildSummary[],
        topItems: [] as TopItemSummary[],
        teammates: [] as { champ: ReferenceChampion; count: number }[],
      };
    }

    const carryList: ViewComp[] = [];
    const flexList: ViewComp[] = [];
    const buildsMap = new Map<string, BuildSummary>();
    const itemStats = new Map<
      string,
      {
        name: string;
        icon: string | null;
        rateSum: number;
        rateWeight: number;
        count: number;
        placeSum: number;
        placeWeight: number;
      }
    >();
    const teammateCounts = new Map<string, number>();

    let totalGames = 0;
    let weightedPlace = 0;
    let weightedTop4 = 0;
    let weightedWin = 0;

    const recordItem = (raw: string, rate: number | null, gamesWeight: number, avgPlace: number | null) => {
      const resolved = resolveItem(raw, itemMap);
      const existing = itemStats.get(resolved.name) ?? {
        name: resolved.name,
        icon: resolved.icon,
        rateSum: 0,
        rateWeight: 0,
        count: 0,
        placeSum: 0,
        placeWeight: 0,
      };
      existing.count += 1;
      if (rate !== null) {
        const w = Math.max(1, gamesWeight);
        existing.rateSum += rate * w;
        existing.rateWeight += w;
      }
      if (avgPlace !== null) {
        const w = Math.max(1, gamesWeight);
        existing.placeSum += avgPlace * w;
        existing.placeWeight += w;
      }
      itemStats.set(resolved.name, existing);
    };

    const recordBuild = (
      rawItems: readonly string[],
      sourceLabel: string,
      compId: string | null,
      avgPlacement: number | null,
      top4Rate: number | null,
      games: number,
    ) => {
      const resolved = rawItems.slice(0, 3).map((r) => resolveItem(r, itemMap));
      if (resolved.length < 2) return;
      const key = [...resolved.map((i) => i.name)].sort().join("|");
      const existing = buildsMap.get(key);
      if (!existing || games > existing.games) {
        buildsMap.set(key, {
          key,
          items: resolved.map((i) => ({ name: i.name, icon: i.icon })),
          sourceLabel,
          compId,
          avgPlacement,
          top4Rate,
          games,
        });
      }
    };

    for (const view of ranked) {
      const comp = view.comp;
      const isPrimaryCarry = comp.carry.id === champion.id;
      const isMergedSubCarry = Boolean(
        comp.mergedVariants?.some((variant) => variant.carryId === champion.id),
      );
      const boardUnit =
        comp.board.find((unit) => unit.id === champion.id) ??
        comp.board.find((unit) => unit.name === champion.name && !/Akali/i.test(champion.id));

      if (!isPrimaryCarry && !boardUnit && !isMergedSubCarry) continue;

      if (isPrimaryCarry) carryList.push(view);
      else flexList.push(view);

      totalGames += view.games;
      weightedPlace += view.avgPlacement * view.games;
      weightedTop4 += view.top4Rate * view.games;
      weightedWin += view.winRate * view.games;

      for (const mate of comp.board) {
        if (mate.id === champion.id || mate.name === champion.name) continue;
        teammateCounts.set(mate.id, (teammateCounts.get(mate.id) ?? 0) + 1);
      }

      if (isPrimaryCarry) {
        for (const entry of comp.carryItems.slice(0, 6)) {
          recordItem(entry.name, entry.rate, view.games, view.avgPlacement);
        }
      }

      if (boardUnit && boardUnit.items.length > 0) {
        recordBuild(boardUnit.items, comp.name, comp.id, view.avgPlacement, view.top4Rate, view.games);
        for (const rawItem of boardUnit.items) {
          recordItem(rawItem, null, view.games, view.avgPlacement);
        }
      }

      for (const itemSet of comp.itemSets) {
        if (itemSet.unitId === champion.id && itemSet.items.length >= 2) {
          recordBuild(
            itemSet.items.map((it) => it.name),
            comp.name,
            comp.id,
            view.avgPlacement,
            view.top4Rate,
            itemSet.games,
          );
        }
      }
    }

    const empiricalCompIds = new Set<string>();
    for (const b of buildsMap.values()) {
      if (b.compId && b.games > 0) empiricalCompIds.add(b.compId);
    }

    const matchGuideToRanked = (guide: CuratedGuide): ViewComp | undefined => {
      const sigs = new Set(guide.signatureNames);
      const carries = new Set(guide.carryNames);
      return ranked.find((v) => {
        if (!sigs.has(v.comp.signature.name)) return false;
        if (carries.has(v.comp.carry.name)) return true;
        return Boolean(v.comp.mergedVariants?.some((mv) => carries.has(mv.carryName)));
      });
    };

    // Supplement builds & items from curated guides so sub-carries/tanks without live carryItems still have clear recommendations
    for (const guide of state.guides) {
      const unit = guide.board?.find(
        (u) => u.id === champion.id || (u.name === champion.name && !/Akali/i.test(champion.id)),
      );
      if (!unit || unit.items.length === 0) continue;
      for (const rawItem of unit.items) {
        recordItem(rawItem, null, 0, null);
      }
      const matched = matchGuideToRanked(guide);
      if (matched && empiricalCompIds.has(matched.comp.id)) continue;
      const guideLabel = matched
        ? matched.comp.name
        : guide.signatureNames[0] && guide.carryNames[0]
          ? `${guide.signatureNames[0]}・${guide.carryNames[0]}`
          : "攻略推薦";
      recordBuild(unit.items, guideLabel, matched?.comp.id ?? null, null, null, 0);
    }

    const builds = [...buildsMap.values()]
      .sort((a, b) => b.games - a.games || (a.avgPlacement ?? 9) - (b.avgPlacement ?? 9))
      .slice(0, 5);

    const items = [...itemStats.values()]
      .map((entry) => ({
        name: entry.name,
        icon: entry.icon,
        rate: entry.rateWeight > 0 ? entry.rateSum / entry.rateWeight : null,
        count: entry.count,
        avgPlacement: entry.placeWeight > 0 ? entry.placeSum / entry.placeWeight : null,
      }))
      .sort((a, b) => {
        if (a.rate !== null && b.rate !== null && Math.abs(b.rate - a.rate) > 1e-4) return b.rate - a.rate;
        if (a.rate !== null && b.rate === null) return -1;
        if (a.rate === null && b.rate !== null) return 1;
        return b.count - a.count || a.name.localeCompare(b.name, "zh-Hant");
      })
      .slice(0, 5);

    const champById = new Map(state.ref.champions.map((c) => [c.id, c]));
    const mateList = [...teammateCounts.entries()]
      .map(([id, count]) => ({ champ: champById.get(id), count }))
      .filter((row): row is { champ: ReferenceChampion; count: number } => Boolean(row.champ))
      .sort((a, b) => b.count - a.count || b.champ.cost - a.champ.cost)
      .slice(0, 8);

    const compCount = carryList.length + flexList.length;
    const summaryKpi =
      totalGames > 0
        ? {
            avgPlacement: weightedPlace / totalGames,
            top4Rate: weightedTop4 / totalGames,
            winRate: weightedWin / totalGames,
            games: totalGames,
            compCount,
          }
        : null;

    return {
      carryComps: carryList,
      flexComps: flexList,
      kpi: summaryKpi,
      recommendedBuilds: builds,
      topItems: items,
      teammates: mateList,
    };
  }, [champion, ranked, state, itemMap]);

  const filter = readStoredFilter();

  if (state.status === "loading") {
    return (
      <main className="champion-page">
        <p className="empty">正在讀取英雄資料。</p>
      </main>
    );
  }

  if (state.status === "error") {
    return (
      <main className="champion-page">
        <p className="empty">{state.message}</p>
      </main>
    );
  }

  if (!champion) {
    return (
      <main className="champion-page">
        <p className="back">
          <a href={formatHash({ name: "home", filter })}>← 返回分層</a>
          <a className="theme-toggle" href={formatHash({ name: "data", section: "champions" })}>
            全部英雄圖鑑
          </a>
        </p>
        <h1>找不到這位英雄</h1>
        <p className="empty">
          找不到代號或名稱為「{championId}」的 Set 19 英雄。
          <a href={formatHash({ name: "data", section: "champions" })}> 查看全部英雄圖鑑</a>
        </p>
      </main>
    );
  }

  const splashSrc =
    !splashFailed && detail?.splashUrl
      ? detail.splashUrl
      : champion.icon
        ? `${import.meta.env.BASE_URL}icons/set19/${champion.icon}`
        : "";

  const totalCompCount = carryComps.length + flexComps.length;

  return (
    <main className="champion-page">
      <div className="champ-topbar">
        <div className="champ-topbar-links">
          <a className="champ-back-link" href={formatHash({ name: "home", filter })}>
            ← 返回分層
          </a>
          <a className="theme-toggle" href={formatHash({ name: "data", section: "champions" })}>
            全部英雄圖鑑
          </a>
          <a className="theme-toggle" href={formatHash({ name: "home", filter, q: champion.name })}>
            首頁篩選此英雄
          </a>
        </div>
        <div className="champ-quick-switch" ref={switchRef}>
          <input
            type="search"
            className="champ-switch-input"
            value={switchQuery}
            placeholder="快速切換英雄（輸入名字或羈絆）"
            aria-label="快速切換英雄"
            onFocus={() => setSwitchOpen(true)}
            onChange={(event) => {
              setSwitchQuery(event.target.value);
              setSwitchOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && quickSwitchResults[0]) {
                event.preventDefault();
                window.location.hash = formatHash({ name: "champion", id: quickSwitchResults[0].id });
                setSwitchOpen(false);
                setSwitchQuery("");
              }
            }}
          />
          {switchOpen && switchQuery.trim().length > 0 && (
            <div className="champ-switch-menu" role="listbox" aria-label="英雄搜尋結果">
              {quickSwitchResults.length === 0 ? (
                <p className="champ-switch-empty">沒有符合的 Set 19 英雄</p>
              ) : (
                quickSwitchResults.map((cand) => (
                  <a
                    key={cand.id}
                    className="champ-switch-item"
                    href={formatHash({ name: "champion", id: cand.id })}
                    onClick={() => {
                      setSwitchOpen(false);
                      setSwitchQuery("");
                    }}
                  >
                    <span className="champ-switch-avatar" data-cost={cand.cost}>
                      <Portrait icon={cand.icon} name={cand.name} />
                    </span>
                    <span className="champ-switch-info">
                      <strong>{cand.name}</strong>
                      <small>{cand.traits.join(" · ")}</small>
                    </span>
                    <span className="cost" data-cost={cand.cost}>
                      {cand.cost} 費
                    </span>
                  </a>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      <header className="champ-page-head">
        <h1>{champion.name} · Set 19 出裝與數據</h1>
        <p className="champ-page-sub">
          整理自 TW2・NA1 實測對局與 {FORECAST_PATCH} 官方繁體技能屬性。
        </p>
      </header>

      <div className="champ-layout">
        {/* LEFT SIDEBAR */}
        <aside className="champ-sidebar">
          <section className="champ-hero-card" data-cost={champion.cost}>
            <div className="champ-splash-wrap">
              {splashSrc && (
                <ResilientImg
                  className="champ-splash-img"
                  src={splashSrc}
                  alt={champion.name}
                  loading="eager"
                  onFinalError={() => setSplashFailed(true)}
                />
              )}
              <div className="champ-splash-scrim" />
              <div className="champ-splash-top">
                <div className="champ-splash-identity">
                  <div className="champ-splash-title-row">
                    {unlockInfo && (
                      <span className="champ-splash-lock" title="需於局內解鎖">
                        <LockSvg />
                      </span>
                    )}
                    <h2>{champion.name}</h2>
                  </div>
                  {detail?.role && (
                    <span className="champ-role-tag" title={detail.roleDesc}>
                      {detail.role}
                    </span>
                  )}
                </div>
              </div>
              <div className="champ-splash-bottom">
                <ul className="champ-splash-traits">
                  {champion.traits.map((traitName) => {
                    const t = traitByName.get(traitName);
                    return (
                      <li key={traitName}>
                        {t?.icon && (
                          <ResilientImg
                            src={`${import.meta.env.BASE_URL}icons/set19/${t.icon}`}
                            alt=""
                            aria-hidden="true"
                          />
                        )}
                        <span>{traitName}</span>
                      </li>
                    );
                  })}
                </ul>
                <span className="champ-splash-cost" data-cost={champion.cost}>
                  {champion.cost} 費
                </span>
              </div>
            </div>

            {detail && (
              <>
                <div className="champ-card-tabs" role="tablist" aria-label="英雄技能與基礎屬性">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={heroTab === "ability"}
                    className={heroTab === "ability" ? "is-on" : ""}
                    onClick={() => setHeroTab("ability")}
                  >
                    技能
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={heroTab === "stats"}
                    className={heroTab === "stats" ? "is-on" : ""}
                    onClick={() => setHeroTab("stats")}
                  >
                    屬性
                  </button>
                </div>

                {heroTab === "ability" ? (
                  <div className="champ-ability-body">
                    <div className="champ-ability-head">
                      <strong>{detail.ability.name}</strong>
                      <span className="champ-mana-pill" title="初始魔力 / 最大魔力">
                        <span className="champ-mana-dot" aria-hidden="true" />
                        {detail.stats.mana[0]}/{detail.stats.mana[1]}
                      </span>
                    </div>
                    <div className="champ-ability-desc">
                      {detail.ability.desc.split("\n\n").map((para, idx) => (
                        <p key={idx}>{para}</p>
                      ))}
                    </div>
                    {detail.ability.scaling.length > 0 && (
                      <dl className="champ-scaling-list">
                        {detail.ability.scaling.map((row, idx) => (
                          <div key={`${row.label}-${idx}`}>
                            <dt>{row.label}</dt>
                            <dd>{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {detail.roleDesc && (
                      <p className="champ-role-passive">
                        <strong>定位特性：</strong>
                        {detail.roleDesc.replace(/\n/g, " ")}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="champ-stats-body">
                    <p className="champ-star-key">
                      <span className="star-1">★</span> / <span className="star-2">★★</span> /{" "}
                      <span className="star-3">★★★</span>
                    </p>
                    <dl className="champ-stat-matrix">
                      <div>
                        <dt>生命</dt>
                        <dd>{detail.stats.hp ? detail.stats.hp.join(" / ") : "—"}</dd>
                      </div>
                      <div>
                        <dt>魔力</dt>
                        <dd>
                          {detail.stats.mana[0]} / {detail.stats.mana[1]}
                        </dd>
                      </div>
                      <div>
                        <dt>物攻</dt>
                        <dd>{detail.stats.ad[0] > 0 ? detail.stats.ad.join(" / ") : "—"}</dd>
                      </div>
                      <div>
                        <dt>魔攻</dt>
                        <dd>{detail.stats.ap}</dd>
                      </div>
                      <div>
                        <dt>物防</dt>
                        <dd>{detail.stats.armor}</dd>
                      </div>
                      <div>
                        <dt>魔防</dt>
                        <dd>{detail.stats.mr}</dd>
                      </div>
                      <div>
                        <dt>攻速</dt>
                        <dd>{detail.stats.attackSpeed.toFixed(2)}</dd>
                      </div>
                      <div>
                        <dt>暴擊率</dt>
                        <dd>{detail.stats.critChance}%</dd>
                      </div>
                      <div>
                        <dt>暴擊傷害</dt>
                        <dd>{detail.stats.critDamage}%</dd>
                      </div>
                      <div>
                        <dt>射程</dt>
                        <dd>{detail.stats.range} 格</dd>
                      </div>
                    </dl>
                  </div>
                )}
              </>
            )}

            {unlockInfo && (
              <div className="champ-card-unlock">
                <p className="champ-card-unlock-head">
                  <LockSvg />
                  <span>解鎖條件</span>
                  {unlockInfo.level && <span className="unlock-badge">{unlockInfo.level} 級</span>}
                </p>
                <p className="champ-card-unlock-text">
                  <UnlockText text={unlockInfo.condition} champions={state.ref.champions} />
                </p>
              </div>
            )}
          </section>

          <section className="champ-side-card champ-kpi-card" aria-label="英雄實測數據">
            <h3>{champion.name} 實測數據</h3>
            {kpi ? (
              <>
                <dl className="champ-kpi-grid">
                  <div>
                    <dt>平均名次</dt>
                    <dd>{formatPlace(kpi.avgPlacement)}</dd>
                  </div>
                  <div>
                    <dt>前四率</dt>
                    <dd>{formatPercent(kpi.top4Rate)}</dd>
                  </div>
                  <div>
                    <dt>冠軍率</dt>
                    <dd>{formatPercent(kpi.winRate)}</dd>
                  </div>
                  <div>
                    <dt>統計樣本</dt>
                    <dd>{formatInt(kpi.games)} 場</dd>
                  </div>
                </dl>
                <p className="champ-kpi-foot">加權統計自 {kpi.compCount} 套排行陣容（TW2＋NA1）</p>
              </>
            ) : (
              <p className="champ-side-empty">目前樣本門檻下暫無此英雄的排行對局統計。</p>
            )}
          </section>

          {compatibleArtifacts.length > 0 && (
            <section className="champ-side-card champ-art-card" aria-label="適配神器推薦">
              <div className="champ-side-head">
                <h3>適配神器</h3>
                <a
                  href={formatHash({
                    name: "artifacts",
                    mode: "champion",
                    championId: champion.id,
                  })}
                >
                  全部 ↗
                </a>
              </div>
              <ul className="champ-art-list">
                {compatibleArtifacts.map((rec) => (
                  <li key={rec.artifactId}>
                    <a
                      className="champ-art-link"
                      href={formatHash({
                        name: "artifacts",
                        mode: "artifact",
                        artifactId: rec.artifactId,
                      })}
                    >
                      {rec.artifactIcon ? (
                        <ResilientImg
                          src={`${import.meta.env.BASE_URL}icons/set19/${rec.artifactIcon}`}
                          alt=""
                        />
                      ) : null}
                      <span className="champ-art-copy">
                        <strong>{rec.artifactName}</strong>
                        <small>{rec.note}</small>
                      </span>
                      <span className={`art-tier-chip is-${rec.artifactTier.toLowerCase()}`}>
                        {rec.artifactTier}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {patchNotes.length > 0 && (
            <section className="champ-side-card champ-patch-card">
              <div className="champ-side-head">
                <h3>{FORECAST_PATCH} 版本改動</h3>
                <a href="#/forecast">全部改動 →</a>
              </div>
              <ul className="champ-side-patch-list">
                {patchNotes.map((note) => (
                  <li key={note.id}>
                    <span className={`forecast-pill is-${note.direction === "buff" ? "up" : "down"}`}>
                      {note.direction === "buff" ? "加強" : "削弱"}
                    </span>
                    <span>{note.summary}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {champion.traits.length > 0 && (
            <section className="champ-side-card champ-fellow-card">
              <h3>同羈絆英雄快速切換</h3>
              <div className="champ-fellow-tabs" role="tablist" aria-label="依羈絆切換同組英雄">
                {champion.traits.map((traitName) => {
                  const t = traitByName.get(traitName);
                  return (
                    <button
                      key={traitName}
                      type="button"
                      role="tab"
                      aria-selected={activeTrait === traitName}
                      className={activeTrait === traitName ? "is-on" : ""}
                      onClick={() => setActiveTrait(traitName)}
                    >
                      {t?.icon && (
                        <ResilientImg
                          src={`${import.meta.env.BASE_URL}icons/set19/${t.icon}`}
                          alt=""
                          aria-hidden="true"
                        />
                      )}
                      <span>{traitName}</span>
                    </button>
                  );
                })}
              </div>
              <ul className="champ-fellow-grid">
                {fellowChampions.map((mate) => (
                  <li key={mate.id}>
                    <a
                      className={mate.id === champion.id ? "champ-fellow-item is-current" : "champ-fellow-item"}
                      href={formatHash({ name: "champion", id: mate.id })}
                      aria-current={mate.id === champion.id ? "page" : undefined}
                    >
                      <span className="champ-fellow-avatar" data-cost={mate.cost}>
                        <Portrait icon={mate.icon} name={mate.name} />
                      </span>
                      <span className="champ-fellow-name">{mate.name}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>

        {/* RIGHT MAIN AREA */}
        <div className="champ-main">
          <div className="champ-top-cards">
            {/* Recommended Builds */}
            <section className="champ-summary-card">
              <div className="champ-summary-head">
                <h2>推薦成裝組合</h2>
                <span className="champ-summary-sub">懸停裝備看合成與效果</span>
              </div>
              {recommendedBuilds.length === 0 ? (
                <p className="champ-side-empty">目前排行陣容與攻略未列出此英雄的固定三件套。</p>
              ) : (
                <ul className="champ-build-rows">
                  {recommendedBuilds.map((build) => (
                    <li key={build.key} className="champ-build-row">
                      <div className="champ-build-icons">
                        {build.items.map((it, idx) => (
                          <ItemHoverIcon
                            key={`${it.name}-${idx}`}
                            name={it.name}
                            icon={it.icon}
                            refItem={refItemByName.get(it.name)}
                            refItemByName={refItemByName}
                          />
                        ))}
                      </div>
                      <div className="champ-build-meta">
                        {build.compId ? (
                          <a href={formatHash({ name: "comp", id: build.compId, filter })}>
                            {build.sourceLabel}
                          </a>
                        ) : (
                          <span>{build.sourceLabel}</span>
                        )}
                      </div>
                      <div className="champ-build-stats">
                        {build.avgPlacement !== null ? (
                          <>
                            <span className="champ-stat-col">
                              <strong>{formatPlace(build.avgPlacement)}</strong>
                              <small>平均名次</small>
                            </span>
                            <span className="champ-stat-col">
                              <strong>{formatPercent(build.top4Rate ?? 0)}</strong>
                              <small>前四率</small>
                            </span>
                          </>
                        ) : (
                          <span className="tag">攻略推薦</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Top Items */}
            <section className="champ-summary-card">
              <div className="champ-summary-head">
                <h2>熱門單件裝備</h2>
                <span className="champ-summary-sub">點擊跳轉裝備圖鑑</span>
              </div>
              {topItems.length === 0 ? (
                <p className="champ-side-empty">目前尚未累積足夠的單件裝備數據。</p>
              ) : (
                <ul className="champ-topitem-rows">
                  {topItems.map((item) => {
                    const refItem = refItemByName.get(item.name);
                    return (
                      <li key={item.name} className="champ-topitem-row">
                        <ItemHoverIcon
                          name={item.name}
                          icon={item.icon}
                          refItem={refItem}
                          refItemByName={refItemByName}
                        />
                        <div className="champ-topitem-info">
                          <a href={formatHash({ name: "data", section: "items", q: item.name })}>
                            {item.name}
                          </a>
                          {refItem?.recipe && refItem.recipe.length > 0 && (
                            <small>{refItem.recipe.join(" + ")}</small>
                          )}
                        </div>
                        <div className="champ-build-stats">
                          {item.avgPlacement !== null && (
                            <span className="champ-stat-col">
                              <strong>{formatPlace(item.avgPlacement)}</strong>
                              <small>平均名次</small>
                            </span>
                          )}
                          <span className="champ-stat-col">
                            <strong>
                              {item.rate !== null ? formatPercent(item.rate) : `${item.count} 套`}
                            </strong>
                            <small>{item.rate !== null ? "實測出場" : "推薦採用"}</small>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Bottom Tabbed Panel */}
          <section className="champ-tabs-panel">
            <div className="champ-main-tabs" role="tablist" aria-label="角色詳情分頁">
              <button
                type="button"
                role="tab"
                aria-selected={mainTab === "synergy"}
                className={mainTab === "synergy" ? "is-on" : ""}
                onClick={() => setMainTab("synergy")}
              >
                羈絆與合作
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mainTab === "comps"}
                className={mainTab === "comps" ? "is-on" : ""}
                onClick={() => setMainTab("comps")}
              >
                推薦陣容 <small>{totalCompCount}</small>
              </button>
            </div>

            {mainTab === "comps" ? (
              <div className="champ-tab-content" role="tabpanel">
                <div className="champ-comp-group">
                  <h3>以此英雄為主C的陣容（{carryComps.length}）</h3>
                  {carryComps.length === 0 ? (
                    <p className="champ-side-empty">
                      目前排行門檻下尚未有以 {champion.name} 為主C的陣容。
                    </p>
                  ) : (
                    <div className="cards">
                      {carryComps.map((view) => (
                        <CompCard
                          key={view.comp.id}
                          view={view}
                          href={formatHash({ name: "comp", id: view.comp.id, filter })}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="champ-comp-group">
                  <h3>棋盤包含此英雄的陣容（{flexComps.length}）</h3>
                  {flexComps.length === 0 ? (
                    <p className="champ-side-empty">
                      目前沒有其他排行陣容將 {champion.name} 列在最終棋盤上。
                    </p>
                  ) : (
                    <div className="cards">
                      {flexComps.map((view) => (
                        <CompCard
                          key={view.comp.id}
                          view={view}
                          href={formatHash({ name: "comp", id: view.comp.id, filter })}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="champ-tab-content" role="tabpanel">
                <div className="champ-synergy-block">
                  <h3>羈絆詳細效果</h3>
                  <div className="champ-trait-cards">
                    {champion.traits.map((traitName) => {
                      const t = traitByName.get(traitName);
                      return (
                        <article key={traitName} className="champ-trait-detail-card">
                          <div className="champ-trait-detail-head">
                            {t?.icon && (
                              <ResilientImg
                                src={`${import.meta.env.BASE_URL}icons/set19/${t.icon}`}
                                alt=""
                                aria-hidden="true"
                              />
                            )}
                            <strong>{traitName}</strong>
                            <a href={formatHash({ name: "data", section: "traits", q: traitName })}>
                              圖鑑 →
                            </a>
                          </div>
                          {t?.effect && <p className="champ-trait-effect">{t.effect}</p>}
                          {t?.breakpoints && t.breakpoints.length > 0 && (
                            <ul className="champ-trait-bps">
                              {t.breakpoints.map((bp, idx) => (
                                <li key={`${bp.level}-${idx}`}>
                                  <span className="champ-bp-num">{bp.level}</span>
                                  <span>{bp.effect}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>

                {heroAugment && (
                  <div className="champ-synergy-block">
                    <h3>專屬英雄強化符文</h3>
                    <article className="champ-hero-aug-card">
                      {heroAugment.icon && (
                        <ResilientImg
                          src={`${import.meta.env.BASE_URL}icons/set19/${heroAugment.icon}`}
                          alt={heroAugment.name}
                        />
                      )}
                      <div>
                        <p className="champ-hero-aug-head">
                          <strong>{heroAugment.name}</strong>
                          <span className="tag">{heroAugment.tier}</span>
                          {heroAugment.rounds && <small>回合 {heroAugment.rounds}</small>}
                        </p>
                        <p className="champ-hero-aug-desc">{heroAugment.description}</p>
                      </div>
                    </article>
                  </div>
                )}

                {collabMatches.length > 0 && (
                  <div className="champ-synergy-block">
                    <h3>所屬合作組合（{collabMatches.length} 組）</h3>
                    <ul className="champ-collab-list">
                      {collabMatches.map((group) => (
                        <li key={group.id} className="champ-collab-card">
                          <a
                            className="champ-collab-id"
                            href={formatHash({ name: "data", section: "collab", collab: [champion.name] })}
                          >
                            #{group.id}
                          </a>
                          <div className="champ-collab-members">
                            {group.champions.map((memberName) => {
                              const mc = champByName.get(memberName);
                              return mc ? (
                                <a
                                  key={memberName}
                                  className={
                                    mc.id === champion.id
                                      ? "champ-collab-member is-self"
                                      : "champ-collab-member"
                                  }
                                  href={formatHash({ name: "champion", id: mc.id })}
                                >
                                  {memberName}
                                </a>
                              ) : (
                                <span key={memberName} className="champ-collab-member">
                                  {memberName}
                                </span>
                              );
                            })}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {teammates.length > 0 && (
                  <div className="champ-synergy-block">
                    <h3>常見搭檔英雄</h3>
                    <ul className="champ-mates-grid">
                      {teammates.map(({ champ, count }) => (
                        <li key={champ.id}>
                          <a
                            className="champ-mate-card"
                            href={formatHash({ name: "champion", id: champ.id })}
                          >
                            <span className="champ-fellow-avatar" data-cost={champ.cost}>
                              <Portrait icon={champ.icon} name={champ.name} />
                            </span>
                            <span className="champ-mate-info">
                              <strong>{champ.name}</strong>
                              <small>同場 {count} 套陣容</small>
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function ItemHoverIcon({
  name,
  icon,
  refItem,
  refItemByName,
}: {
  name: string;
  icon: string | null;
  refItem?: ReferenceItem;
  refItemByName: ReadonlyMap<string, ReferenceItem>;
}) {
  const recipe = refItem?.recipe ?? [];
  return (
    <span className="item-hover-wrap">
      <a
        className="item-hover-link"
        href={formatHash({ name: "data", section: "items", q: name })}
        aria-label={`${name}（點擊查看裝備圖鑑）`}
      >
        {icon ? (
          <ResilientImg
            src={`${import.meta.env.BASE_URL}icons/set19/${icon}`}
            alt={name}
            draggable={false}
          />
        ) : (
          <span className="item-hover-fallback">{name.slice(0, 2)}</span>
        )}
      </a>
      <span className="item-hover-card" role="tooltip">
        <span className="item-hover-head">
          {icon && (
            <ResilientImg
              src={`${import.meta.env.BASE_URL}icons/set19/${icon}`}
              alt=""
              aria-hidden="true"
            />
          )}
          <strong>{name}</strong>
          {refItem?.category && <span className="item-hover-cat">{refItem.category}</span>}
        </span>
        {recipe.length > 0 && (
          <span className="item-hover-recipe">
            {recipe.map((part, idx) => {
              const partRef = refItemByName.get(part);
              return (
                <span key={`${part}-${idx}`} className="item-hover-part">
                  {idx > 0 && <span className="item-hover-plus">+</span>}
                  {partRef?.icon && (
                    <ResilientImg
                      src={`${import.meta.env.BASE_URL}icons/set19/${partRef.icon}`}
                      alt=""
                      aria-hidden="true"
                    />
                  )}
                  <span>{part}</span>
                </span>
              );
            })}
          </span>
        )}
        {refItem?.effect && <span className="item-hover-effect">{refItem.effect}</span>}
      </span>
    </span>
  );
}
