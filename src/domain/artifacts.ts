import type { ChampionDetailEntry } from "./championDetails";
import { itemLabelMap, resolveItem, type ItemLabel } from "./liveBoard";
import type { ReferenceChampion, ReferenceData, ReferenceItem } from "./reference";
import type { CompRecord } from "./types";

export type ArtifactTier = "S" | "A" | "B" | "C";
export type HolderPriority = "優先考慮" | "可選" | "備選";

export const ARTIFACT_TIERS: readonly ArtifactTier[] = ["S", "A", "B", "C"];
export const MIN_ARTIFACT_SAMPLE = 10;

export interface ArtifactGuideHolder {
  championId: string;
  priority: HolderPriority;
  pairItems: string[];
  note: string;
}

export interface ArtifactGuideEntry {
  id: string;
  tier: ArtifactTier;
  popularity: number;
  aliases: string[];
  shortDesc: string;
  holders: ArtifactGuideHolder[];
}

export interface ArtifactGuidesDoc {
  patch: string;
  updatedAt: string;
  note: string;
  artifacts: ArtifactGuideEntry[];
}

export interface ArtifactHolderStats {
  games: number;
  placementSum: number;
  avgPlacement: number;
  delta: number;
  pairCounts?: Record<string, number>;
  topPairItems: string[];
}

export interface ArtifactItemStats {
  games: number;
  placementSum: number;
  avgPlacement: number;
  delta: number;
  holders: Record<string, ArtifactHolderStats>;
}

export interface ArtifactStatsDoc {
  patch: string;
  generatedAt: string;
  totalBoards: number;
  seenMatchIds?: string[];
  unitBaselines?: Record<string, { games: number; placementSum: number }>;
  artifacts: Record<string, ArtifactItemStats>;
}

export interface ResolvedPairItem {
  name: string;
  icon: string | null;
  refItem?: ReferenceItem;
}

export interface ArtifactHolderView {
  championId: string;
  championName: string;
  cost: number;
  icon: string;
  splashUrl: string | null;
  traits: string[];
  priority: HolderPriority;
  pairItems: ResolvedPairItem[];
  note: string;
  // Live empirical stats (only populated when games >= MIN_ARTIFACT_SAMPLE)
  games: number;
  avgPlacement: number | null;
  delta: number | null;
  hasLiveStats: boolean;
}

export interface ArtifactView {
  id: string;
  name: string;
  icon: string;
  stats: string[];
  effect: string;
  shortDesc: string;
  tier: ArtifactTier;
  popularity: number;
  aliases: string[];
  // Live global artifact stats (when games >= MIN_ARTIFACT_SAMPLE)
  games: number;
  avgPlacement: number | null;
  delta: number | null;
  hasLiveStats: boolean;
  holders: ArtifactHolderView[];
}

export interface HeroArtifactMatch {
  artifactId: string;
  artifactName: string;
  artifactIcon: string;
  artifactTier: ArtifactTier;
  artifactStats: string[];
  artifactShortDesc: string;
  priority: HolderPriority;
  pairItems: ResolvedPairItem[];
  note: string;
  games: number;
  avgPlacement: number | null;
  delta: number | null;
  hasLiveStats: boolean;
}

export interface HeroArtifactEntry {
  champion: ReferenceChampion;
  splashUrl: string | null;
  matches: HeroArtifactMatch[];
}

const TIER_RANK: Record<ArtifactTier, number> = { S: 0, A: 1, B: 2, C: 3 };
const PRIORITY_RANK: Record<HolderPriority, number> = { 優先考慮: 0, 可選: 1, 備選: 2 };

export function buildArtifactCatalog(
  guidesDoc: ArtifactGuidesDoc,
  statsDoc: ArtifactStatsDoc | null,
  ref: ReferenceData,
  details: Record<string, ChampionDetailEntry> = {},
): ArtifactView[] {
  const itemById = new Map(ref.items.map((item) => [item.id, item]));
  const itemByName = new Map(ref.items.map((item) => [item.name, item]));
  const champById = new Map(ref.champions.map((c) => [c.id, c]));
  const labels: ReadonlyMap<string, ItemLabel> = itemLabelMap(ref.items);

  const resolvePairs = (rawNames: readonly string[]): ResolvedPairItem[] =>
    rawNames.slice(0, 2).map((raw) => {
      const resolved = resolveItem(raw, labels);
      return {
        name: resolved.name,
        icon: resolved.icon,
        refItem: itemByName.get(resolved.name),
      };
    });

  return guidesDoc.artifacts.map((guide) => {
    const refItem = itemById.get(guide.id);
    const liveArt = statsDoc?.artifacts?.[guide.id];
    const hasArtLive = Boolean(liveArt && liveArt.games >= MIN_ARTIFACT_SAMPLE);

    const holderById = new Map<string, ArtifactHolderView>();

    for (const h of guide.holders) {
      const champ = champById.get(h.championId);
      if (!champ) continue;
      const liveHolder = liveArt?.holders?.[h.championId];
      const hasLive = Boolean(liveHolder && liveHolder.games >= MIN_ARTIFACT_SAMPLE);
      const pairs =
        hasLive && liveHolder!.topPairItems.length >= 2
          ? resolvePairs(liveHolder!.topPairItems)
          : resolvePairs(h.pairItems);

      holderById.set(champ.id, {
        championId: champ.id,
        championName: champ.name,
        cost: champ.cost,
        icon: champ.icon,
        splashUrl: details[champ.id]?.splashUrl ?? null,
        traits: champ.traits,
        priority: h.priority,
        pairItems: pairs,
        note: h.note,
        games: liveHolder?.games ?? 0,
        avgPlacement: hasLive ? liveHolder!.avgPlacement : null,
        delta: hasLive ? liveHolder!.delta : null,
        hasLiveStats: hasLive,
      });
    }

    // Also include any unexpected high-sample empirical holders discovered from TW2+NA1 matches
    if (liveArt?.holders) {
      for (const [cid, liveHolder] of Object.entries(liveArt.holders)) {
        if (holderById.has(cid) || liveHolder.games < MIN_ARTIFACT_SAMPLE) continue;
        const champ = champById.get(cid);
        if (!champ) continue;
        const priority: HolderPriority =
          liveHolder.delta <= -0.35 ? "優先考慮" : liveHolder.delta <= -0.1 ? "可選" : "備選";
        holderById.set(cid, {
          championId: champ.id,
          championName: champ.name,
          cost: champ.cost,
          icon: champ.icon,
          splashUrl: details[champ.id]?.splashUrl ?? null,
          traits: champ.traits,
          priority,
          pairItems: resolvePairs(liveHolder.topPairItems),
          note: "來自 TW2・NA1 實測高頻攜帶組合。",
          games: liveHolder.games,
          avgPlacement: liveHolder.avgPlacement,
          delta: liveHolder.delta,
          hasLiveStats: true,
        });
      }
    }

    const holders = [...holderById.values()].sort((a, b) => {
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) return pDiff;
      if (a.hasLiveStats && b.hasLiveStats) {
        return (a.delta ?? 0) - (b.delta ?? 0) || b.games - a.games;
      }
      if (a.hasLiveStats !== b.hasLiveStats) return a.hasLiveStats ? -1 : 1;
      return b.cost - a.cost || a.championName.localeCompare(b.championName, "zh-Hant");
    });

    return {
      id: guide.id,
      name: refItem?.name ?? guide.id,
      icon: refItem?.icon ?? `items/${guide.id}.png`,
      stats: refItem?.stats ?? [],
      effect: refItem?.effect ?? guide.shortDesc,
      shortDesc: guide.shortDesc,
      tier: guide.tier,
      popularity: guide.popularity,
      aliases: guide.aliases,
      games: liveArt?.games ?? 0,
      avgPlacement: hasArtLive ? liveArt!.avgPlacement : null,
      delta: hasArtLive ? liveArt!.delta : null,
      hasLiveStats: hasArtLive,
      holders,
    };
  });
}

export function buildHeroArtifactIndex(
  artifacts: readonly ArtifactView[],
  ref: ReferenceData,
  details: Record<string, ChampionDetailEntry> = {},
): HeroArtifactEntry[] {
  const byChamp = new Map<string, HeroArtifactMatch[]>();

  for (const art of artifacts) {
    for (const h of art.holders) {
      const list = byChamp.get(h.championId) ?? [];
      list.push({
        artifactId: art.id,
        artifactName: art.name,
        artifactIcon: art.icon,
        artifactTier: art.tier,
        artifactStats: art.stats,
        artifactShortDesc: art.shortDesc,
        priority: h.priority,
        pairItems: h.pairItems,
        note: h.note,
        games: h.games,
        avgPlacement: h.avgPlacement,
        delta: h.delta,
        hasLiveStats: h.hasLiveStats,
      });
      byChamp.set(h.championId, list);
    }
  }

  const out: HeroArtifactEntry[] = [];
  for (const champ of ref.champions) {
    const matches = (byChamp.get(champ.id) ?? []).sort((a, b) => {
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) return pDiff;
      const tDiff = TIER_RANK[a.artifactTier] - TIER_RANK[b.artifactTier];
      if (tDiff !== 0) return tDiff;
      if (a.hasLiveStats && b.hasLiveStats) return (a.delta ?? 0) - (b.delta ?? 0);
      return a.artifactName.localeCompare(b.artifactName, "zh-Hant");
    });
    if (matches.length === 0) continue;
    out.push({
      champion: champ,
      splashUrl: details[champ.id]?.splashUrl ?? null,
      matches,
    });
  }

  return out.sort(
    (a, b) =>
      b.matches.filter((m) => m.priority === "優先考慮").length -
        a.matches.filter((m) => m.priority === "優先考慮").length ||
      b.matches.length - a.matches.length ||
      b.champion.cost - a.champion.cost ||
      a.champion.name.localeCompare(b.champion.name, "zh-Hant"),
  );
}

export function filterHoldersByComp(
  holders: readonly ArtifactHolderView[],
  comp: CompRecord | null,
): ArtifactHolderView[] {
  if (!comp) return [...holders];
  const boardIds = new Set(comp.board.map((u) => u.id));
  boardIds.add(comp.carry.id);
  return holders.filter((h) => boardIds.has(h.championId));
}

export function matchesArtifactSearch(artifact: ArtifactView, rawQuery: string): boolean {
  const needle = rawQuery.trim().toLocaleLowerCase("zh-Hant");
  if (!needle) return true;
  if (artifact.name.toLocaleLowerCase("zh-Hant").includes(needle)) return true;
  if (artifact.id.toLocaleLowerCase("zh-Hant").includes(needle)) return true;
  if (artifact.aliases.some((a) => a.toLocaleLowerCase("zh-Hant").includes(needle))) return true;
  if (artifact.shortDesc.toLocaleLowerCase("zh-Hant").includes(needle)) return true;
  if (artifact.holders.some((h) => h.championName.toLocaleLowerCase("zh-Hant").includes(needle))) return true;
  return false;
}
