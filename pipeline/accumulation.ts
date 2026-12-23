import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { emptyServers, type ClusterTotals, type CountedBoard } from "./riot";
import type { Dataset, ServerId, ServerStats } from "../src/domain/types";
import type { ArtifactStatsDoc } from "../src/domain/artifacts";
import { SAMPLE_BOARDS_PER_CLUSTER, type SavedCluster } from "./collection-progress";

export const ACCUMULATION_VERSION = 1;
export const ACCUMULATED_RELATIVE_PATH = "data/accumulated-collection.json";

export interface StoredBoard {
  server: ServerId;
  placement: number;
  clusterKey: string;
  carryId: string;
  signatureType: "trait" | "augment";
  signatureId: string;
  units: CountedBoard["units"];
  augmentIds: string[];
  carryItemNames: string[];
}

export interface AccumulatedCluster {
  key: string;
  carryId: string;
  signatureType: "trait" | "augment";
  signatureId: string;
  servers: Record<ServerId, ServerStats>;
}

/** Durable collected dataset. Match ids and cluster totals only — no player PUUIDs. */
export interface AccumulatedCollection {
  version: 1;
  servers: ["TW2", "NA1"];
  balanceCutoff: string | null;
  rankFilter: "DIAMOND+" | "EMERALD+";
  seededFromPublished: boolean;
  collectedMatchCount: number;
  emeraldPlayersCollected: number;
  seenMatchIds: { TW2: string[]; NA1: string[] };
  clusters: AccumulatedCluster[];
  sampleBoards: StoredBoard[];
}

export function emptyAccumulated(balanceCutoff: string | null = null): AccumulatedCollection {
  return {
    version: ACCUMULATION_VERSION,
    servers: ["TW2", "NA1"],
    balanceCutoff,
    rankFilter: "DIAMOND+",
    seededFromPublished: false,
    collectedMatchCount: 0,
    emeraldPlayersCollected: 0,
    seenMatchIds: { TW2: [], NA1: [] },
    clusters: [],
    sampleBoards: [],
  };
}

export function totalObservedGames(store: AccumulatedCollection): number {
  return store.clusters.reduce(
    (sum, cluster) =>
      sum + cluster.servers.TW2.games + cluster.servers.KR.games + cluster.servers.NA1.games,
    0,
  );
}

export function seenMatchCount(store: AccumulatedCollection): number {
  return store.seenMatchIds.TW2.length + store.seenMatchIds.NA1.length;
}

export function hasSeenMatch(store: AccumulatedCollection, server: ServerId, matchId: string): boolean {
  if (server === "TW2") return store.seenMatchIds.TW2.includes(matchId);
  if (server === "NA1") return store.seenMatchIds.NA1.includes(matchId);
  return false;
}

export function accumulatedToClusters(store: AccumulatedCollection): Map<string, ClusterTotals> {
  const map = new Map<string, ClusterTotals>();
  for (const cluster of store.clusters) {
    map.set(cluster.key, {
      key: cluster.key,
      carryId: cluster.carryId,
      signatureType: cluster.signatureType,
      signatureId: cluster.signatureId,
      servers: {
        TW2: { ...emptyServers().TW2, ...cluster.servers.TW2 },
        KR: { ...emptyServers().KR, ...cluster.servers.KR },
        NA1: { ...emptyServers().NA1, ...cluster.servers.NA1 },
      },
      players: { TW2: new Set<string>(), KR: new Set<string>(), NA1: new Set<string>() },
    });
  }
  return map;
}

export function clustersToAccumulated(
  clusters: Map<string, ClusterTotals>,
  previous: AccumulatedCollection,
): AccumulatedCluster[] {
  return [...clusters.values()].map((cluster) => {
    const prior = previous.clusters.find((item) => item.key === cluster.key);
    return {
      key: cluster.key,
      carryId: cluster.carryId,
      signatureType: cluster.signatureType,
      signatureId: cluster.signatureId,
      servers: {
        TW2: mergeServerStats(prior?.servers.TW2, cluster.servers.TW2, cluster.players.TW2.size),
        KR: mergeServerStats(prior?.servers.KR, cluster.servers.KR, cluster.players.KR.size),
        NA1: mergeServerStats(prior?.servers.NA1, cluster.servers.NA1, cluster.players.NA1.size),
      },
    };
  });
}

function mergeServerStats(
  prior: ServerStats | undefined,
  current: ServerStats,
  playerSetSize: number,
): ServerStats {
  return {
    games: current.games,
    wins: current.wins,
    top4: current.top4,
    placementSum: current.placementSum,
    uniquePlayers: Math.max(prior?.uniquePlayers ?? 0, current.uniquePlayers, playerSetSize),
  };
}

export function stripBoard(board: CountedBoard): StoredBoard {
  return {
    server: board.server,
    placement: board.placement,
    clusterKey: board.clusterKey,
    carryId: board.carryId,
    signatureType: board.signatureType,
    signatureId: board.signatureId,
    units: board.units,
    augmentIds: board.augmentIds,
    carryItemNames: board.carryItemNames,
  };
}

export function storedBoardToCounted(board: StoredBoard): CountedBoard {
  return { ...board, puuid: "" };
}

/** Record one board into running cluster totals. Sample boards stay bounded and omit PUUIDs. */
export function recordAccumulatedBoard(
  clusters: Map<string, ClusterTotals>,
  sample: StoredBoard[],
  board: CountedBoard,
): void {
  const existing = clusters.get(board.clusterKey) ?? {
    key: board.clusterKey,
    carryId: board.carryId,
    signatureType: board.signatureType,
    signatureId: board.signatureId,
    servers: emptyServers(),
    players: { TW2: new Set<string>(), KR: new Set<string>(), NA1: new Set<string>() },
  };
  const stats = existing.servers[board.server];
  stats.games += 1;
  stats.placementSum += board.placement;
  if (board.placement === 1) stats.wins += 1;
  if (board.placement <= 4) stats.top4 += 1;
  if (board.puuid) existing.players[board.server].add(board.puuid);
  stats.uniquePlayers = Math.max(stats.uniquePlayers, existing.players[board.server].size);
  clusters.set(board.clusterKey, existing);
  const kept = sample.reduce((count, item) => count + (item.clusterKey === board.clusterKey ? 1 : 0), 0);
  if (kept < SAMPLE_BOARDS_PER_CLUSTER) sample.push(stripBoard(board));
}

/**
 * Append one newly collected match. Returns false when the match id was already stored,
 * so a later hour cannot count the same match twice.
 */
export function appendCollectedMatch(
  store: AccumulatedCollection,
  clusters: Map<string, ClusterTotals>,
  sample: StoredBoard[],
  server: "TW2" | "NA1",
  matchId: string,
  boards: readonly CountedBoard[],
): boolean {
  if (!matchId || hasSeenMatch(store, server, matchId)) return false;
  store.seenMatchIds[server].push(matchId);
  store.collectedMatchCount += 1;
  for (const board of boards) recordAccumulatedBoard(clusters, sample, board);
  return true;
}

export function seedAccumulatedFromPublished(
  dataset: Dataset | null,
  artifacts: ArtifactStatsDoc | null,
  balanceCutoff: string | null = null,
): AccumulatedCollection {
  const store = emptyAccumulated(balanceCutoff ?? dataset?.meta.patch.balanceCutoff ?? null);
  if (!dataset || dataset.meta.isSample || dataset.meta.source !== "riot") return store;
  store.seededFromPublished = true;
  store.rankFilter = dataset.meta.rankFilter;
  for (const comp of dataset.comps) {
    store.clusters.push({
      key: comp.clusterKey,
      carryId: comp.carry.id,
      signatureType: comp.signature.type,
      signatureId: comp.signature.id,
      servers: {
        TW2: { ...emptyServers().TW2, ...comp.servers.TW2 },
        KR: { ...emptyServers().KR, ...comp.servers.KR },
        NA1: { ...emptyServers().NA1, ...comp.servers.NA1 },
      },
    });
  }
  for (const matchId of artifacts?.seenMatchIds ?? []) {
    if (matchId.startsWith("TW2_")) store.seenMatchIds.TW2.push(matchId);
    else if (matchId.startsWith("NA1_")) store.seenMatchIds.NA1.push(matchId);
  }
  store.collectedMatchCount = seenMatchCount(store);
  return store;
}

export function shouldKeepPreviousAccumulated(
  previous: AccumulatedCollection | null,
  candidate: AccumulatedCollection,
): boolean {
  if (!previous) return candidate.clusters.length === 0 && totalObservedGames(candidate) === 0;
  if (candidate.clusters.length === 0 && previous.clusters.length > 0) return true;
  if (totalObservedGames(candidate) < totalObservedGames(previous)) return true;
  if (seenMatchCount(candidate) < seenMatchCount(previous)) return true;
  if (candidate.collectedMatchCount < previous.collectedMatchCount) return true;
  return false;
}

export function syncAccumulatedFromClusters(
  store: AccumulatedCollection,
  clusters: Map<string, ClusterTotals>,
  sample: StoredBoard[],
): void {
  store.clusters = clustersToAccumulated(clusters, store);
  store.sampleBoards = sample.map((board) => ({ ...board }));
}

export async function readAccumulated(
  file: string,
  balanceCutoff: string | null = null,
): Promise<AccumulatedCollection | null> {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as AccumulatedCollection;
    if (parsed.version !== ACCUMULATION_VERSION) return null;
    if (parsed.servers?.join(",") !== "TW2,NA1") return null;
    if ((parsed.balanceCutoff ?? null) !== (balanceCutoff ?? null) && balanceCutoff) {
      // A new patch window starts a fresh accumulation. Old published comps stay until the new window has data.
      return null;
    }
    return {
      ...emptyAccumulated(parsed.balanceCutoff ?? null),
      ...parsed,
      seenMatchIds: {
        TW2: [...(parsed.seenMatchIds?.TW2 ?? [])],
        NA1: [...(parsed.seenMatchIds?.NA1 ?? [])],
      },
      clusters: [...(parsed.clusters ?? [])],
      sampleBoards: [...(parsed.sampleBoards ?? [])],
    };
  } catch {
    return null;
  }
}

export async function writeAccumulated(file: string, store: AccumulatedCollection): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  await writeFile(temporary, `${JSON.stringify(store)}\n`, "utf8");
  await rename(temporary, file);
}

export function accumulatedContainsPuuid(store: AccumulatedCollection): boolean {
  const raw = JSON.stringify(store);
  return /"puuid"\s*:/.test(raw);
}

export function savedClustersFromAccumulated(store: AccumulatedCollection): SavedCluster[] {
  return store.clusters.map((cluster) => ({
    key: cluster.key,
    carryId: cluster.carryId,
    signatureType: cluster.signatureType,
    signatureId: cluster.signatureId,
    servers: cluster.servers,
    players: { TW2: [], KR: [], NA1: [] },
  }));
}
