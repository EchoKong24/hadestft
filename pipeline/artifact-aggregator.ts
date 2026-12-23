import type { ArtifactItemStats, ArtifactStatsDoc } from "../src/domain/artifacts";
import { localizeItem, type ItemLabel } from "../src/domain/liveBoard";
import type { GameCatalog, MatchInfo } from "./riot";

export interface ArtifactMatchPayload {
  metadata?: { match_id?: string };
  info?: MatchInfo;
}

const MAX_SEEN_MATCHES = 25000;
const GLOBAL_AVG_PLACEMENT = 4.5;

export interface ArtifactAccumulator {
  patch: string;
  totalBoards: number;
  seenMatchIds: Set<string>;
  unitBaselines: Map<string, { games: number; placementSum: number }>;
  artifacts: Map<
    string,
    {
      games: number;
      placementSum: number;
      holders: Map<
        string,
        {
          games: number;
          placementSum: number;
          pairCounts: Map<string, number>;
        }
      >;
    }
  >;
  artifactIdSet: ReadonlySet<string>;
}

export function createArtifactAccumulator(
  existing: ArtifactStatsDoc | null,
  patch: string,
  artifactIds: readonly string[],
): ArtifactAccumulator {
  const artifactIdSet = new Set(artifactIds);
  const acc: ArtifactAccumulator = {
    patch,
    totalBoards: 0,
    seenMatchIds: new Set(),
    unitBaselines: new Map(),
    artifacts: new Map(),
    artifactIdSet,
  };

  if (!existing || existing.patch !== patch) return acc;

  acc.totalBoards = existing.totalBoards || 0;
  for (const mid of existing.seenMatchIds ?? []) {
    acc.seenMatchIds.add(mid);
  }
  for (const [uid, base] of Object.entries(existing.unitBaselines ?? {})) {
    acc.unitBaselines.set(uid, { games: base.games, placementSum: base.placementSum });
  }
  for (const [aid, aStat] of Object.entries(existing.artifacts ?? {})) {
    const holders = new Map<string, { games: number; placementSum: number; pairCounts: Map<string, number> }>();
    for (const [uid, hStat] of Object.entries(aStat.holders ?? {})) {
      const pairCounts = new Map<string, number>();
      for (const [itemName, cnt] of Object.entries(hStat.pairCounts ?? {})) {
        pairCounts.set(itemName, cnt);
      }
      holders.set(uid, {
        games: hStat.games,
        placementSum: hStat.placementSum,
        pairCounts,
      });
    }
    acc.artifacts.set(aid, {
      games: aStat.games,
      placementSum: aStat.placementSum,
      holders,
    });
  }
  return acc;
}

function normalizeUnitId(rawId: string | undefined, catalog: GameCatalog): string | null {
  if (!rawId) return null;
  if (catalog.units[rawId]) return rawId;
  const lower = rawId.toLowerCase();
  for (const key of Object.keys(catalog.units)) {
    if (key.toLowerCase() === lower) return key;
  }
  return null;
}

function matchArtifactId(rawItem: string, artifactIdSet: ReadonlySet<string>): string | null {
  if (artifactIdSet.has(rawItem)) return rawItem;
  const lower = rawItem.toLowerCase();
  for (const id of artifactIdSet) {
    if (id.toLowerCase() === lower) return id;
  }
  return null;
}

export function recordMatchArtifacts(
  acc: ArtifactAccumulator,
  match: ArtifactMatchPayload,
  catalog: GameCatalog,
  itemLabels: ReadonlyMap<string, ItemLabel>,
  balanceCutoffIso: string | null = null,
): void {
  const matchId = match.metadata?.match_id;
  if (matchId && acc.seenMatchIds.has(matchId)) return;

  const queueId = match.info?.queue_id;
  if (typeof queueId === "number" && queueId !== 1100) return;

  const gameTime = match.info?.game_datetime;
  if (balanceCutoffIso && typeof gameTime === "number") {
    const cutoffMs = Date.parse(balanceCutoffIso);
    if (Number.isFinite(cutoffMs) && gameTime < cutoffMs) return;
  }

  const participants = match.info?.participants ?? [];
  if (participants.length === 0) return;

  if (matchId) acc.seenMatchIds.add(matchId);

  for (const participant of participants) {
    const placement = participant.placement;
    if (typeof placement !== "number" || placement < 1 || placement > 8) continue;
    acc.totalBoards += 1;

    const seenUnitsOnBoard = new Set<string>();
    for (const unit of participant.units ?? []) {
      const unitId = normalizeUnitId(unit.character_id, catalog);
      if (!unitId) continue;

      if (!seenUnitsOnBoard.has(unitId)) {
        seenUnitsOnBoard.add(unitId);
        const base = acc.unitBaselines.get(unitId) ?? { games: 0, placementSum: 0 };
        base.games += 1;
        base.placementSum += placement;
        acc.unitBaselines.set(unitId, base);
      }

      const items = unit.itemNames ?? [];
      if (items.length === 0) continue;

      const unitArtifacts = new Set<string>();
      for (const rawItem of items) {
        const artId = matchArtifactId(rawItem, acc.artifactIdSet);
        if (artId) unitArtifacts.add(artId);
      }
      if (unitArtifacts.size === 0) continue;

      for (const artId of unitArtifacts) {
        let artBucket = acc.artifacts.get(artId);
        if (!artBucket) {
          artBucket = { games: 0, placementSum: 0, holders: new Map() };
          acc.artifacts.set(artId, artBucket);
        }
        artBucket.games += 1;
        artBucket.placementSum += placement;

        let holderBucket = artBucket.holders.get(unitId);
        if (!holderBucket) {
          holderBucket = { games: 0, placementSum: 0, pairCounts: new Map() };
          artBucket.holders.set(unitId, holderBucket);
        }
        holderBucket.games += 1;
        holderBucket.placementSum += placement;

        for (const rawOther of items) {
          if (matchArtifactId(rawOther, acc.artifactIdSet) === artId) continue;
          const label = localizeItem(rawOther, itemLabels);
          if (!label) continue;
          holderBucket.pairCounts.set(label, (holderBucket.pairCounts.get(label) ?? 0) + 1);
        }
      }
    }
  }
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export function finalizeArtifactStats(acc: ArtifactAccumulator): ArtifactStatsDoc {
  const unitBaselines: Record<string, { games: number; placementSum: number }> = {};
  for (const [uid, base] of acc.unitBaselines.entries()) {
    unitBaselines[uid] = { games: base.games, placementSum: base.placementSum };
  }

  const artifacts: Record<string, ArtifactItemStats> = {};
  for (const [aid, aBucket] of acc.artifacts.entries()) {
    const avgPlacement = aBucket.games > 0 ? aBucket.placementSum / aBucket.games : GLOBAL_AVG_PLACEMENT;
    const holders: ArtifactItemStats["holders"] = {};

    for (const [uid, hBucket] of aBucket.holders.entries()) {
      const hAvg = hBucket.games > 0 ? hBucket.placementSum / hBucket.games : GLOBAL_AVG_PLACEMENT;
      const base = acc.unitBaselines.get(uid);
      const baseAvg = base && base.games > 0 ? base.placementSum / base.games : GLOBAL_AVG_PLACEMENT;
      const topPairItems = [...hBucket.pairCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([name]) => name);
      const pairCounts: Record<string, number> = {};
      for (const [name, cnt] of [...hBucket.pairCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
        pairCounts[name] = cnt;
      }
      holders[uid] = {
        games: hBucket.games,
        placementSum: hBucket.placementSum,
        avgPlacement: round2(hAvg),
        delta: round2(hAvg - baseAvg),
        pairCounts,
        topPairItems,
      };
    }

    artifacts[aid] = {
      games: aBucket.games,
      placementSum: aBucket.placementSum,
      avgPlacement: round2(avgPlacement),
      delta: round2(avgPlacement - GLOBAL_AVG_PLACEMENT),
      holders,
    };
  }

  const seenList = [...acc.seenMatchIds];
  const trimmedSeen = seenList.length > MAX_SEEN_MATCHES ? seenList.slice(-MAX_SEEN_MATCHES) : seenList;

  return {
    patch: acc.patch,
    generatedAt: new Date().toISOString(),
    totalBoards: acc.totalBoards,
    seenMatchIds: trimmedSeen,
    unitBaselines,
    artifacts,
  };
}
