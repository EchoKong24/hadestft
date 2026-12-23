import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  emptyServers,
  planSampleOrder,
  type ClusterTotals,
  type CountedBoard,
  type LadderCursor,
  type RankedCohort,
  type SampledPlayer,
} from "./riot";
import type { ServerId, ServerStats } from "../src/domain/types";

export const PROGRESS_VERSION = 2;
export const SAMPLE_BOARDS_PER_CLUSTER = 24;

export interface SavedCluster {
  key: string;
  carryId: string;
  signatureType: "trait" | "augment";
  signatureId: string;
  servers: Record<ServerId, ServerStats>;
  players: Record<ServerId, string[]>;
}

/** Resume state for an Emerald+ collect. This is not the published dataset. */
export interface CollectionProgress {
  version: 2;
  servers: ["TW2", "NA1"];
  balanceCutoff?: string | null;
  listingComplete: boolean;
  openCursors: LadderCursor[];
  cohorts: RankedCohort[];
  knownPuuids?: { TW2: string[]; NA1: string[] };
  nextPlayer: number;
  fetchedPuuids: { TW2: string[]; NA1: string[] };
  seenMatchIds: { TW2: string[]; NA1: string[] };
  clusters: SavedCluster[];
  sampleBoards: CountedBoard[];
  /** Completed full passes over the current Emerald+ listing. */
  passCount: number;
}

export function emptyProgress(balanceCutoff: string | null = null): CollectionProgress {
  return {
    version: 2,
    servers: ["TW2", "NA1"],
    balanceCutoff,
    listingComplete: false,
    openCursors: [],
    cohorts: [],
    knownPuuids: { TW2: [], NA1: [] },
    nextPlayer: 0,
    fetchedPuuids: { TW2: [], NA1: [] },
    seenMatchIds: { TW2: [], NA1: [] },
    clusters: [],
    sampleBoards: [],
    passCount: 0,
  };
}

export async function readProgress(file: string, balanceCutoff: string | null = null): Promise<CollectionProgress> {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as CollectionProgress;
    if (parsed.version !== PROGRESS_VERSION) return emptyProgress(balanceCutoff);
    if (parsed.servers.join(",") !== "TW2,NA1") return emptyProgress(balanceCutoff);
    if ((parsed.balanceCutoff ?? null) !== (balanceCutoff ?? null)) return emptyProgress(balanceCutoff);
    return { ...emptyProgress(balanceCutoff), ...parsed, passCount: parsed.passCount ?? 0 };
  } catch {
    return emptyProgress(balanceCutoff);
  }
}

export async function writeProgress(file: string, progress: CollectionProgress): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  await writeFile(temporary, `${JSON.stringify(progress)}\n`, "utf8");
  await rename(temporary, file);
}

/** Players still waiting to be collected. Already-fetched PUUIDs are omitted; do not slice this list again. */
export function uncollectedSampleOrder(
  cohorts: readonly RankedCohort[],
  fetchedPuuids: { TW2?: readonly string[]; NA1?: readonly string[] } | undefined,
): SampledPlayer[] {
  const fetched = {
    TW2: new Set(fetchedPuuids?.TW2 ?? []),
    NA1: new Set(fetchedPuuids?.NA1 ?? []),
  };
  return planSampleOrder(cohorts).filter((player) => {
    if (player.server !== "TW2" && player.server !== "NA1") return false;
    return !fetched[player.server].has(player.puuid);
  });
}

/**
 * Reset pass cursors and fetched PUUIDs when listing is complete and every listed player has been collected.
 * Keeps seenMatchIds and cluster totals intact so the next pass only appends unseen matches.
 */
export function finishPassIfComplete(
  progress: CollectionProgress,
  stop: "complete" | "time" | "rate" | "error",
): CollectionProgress {
  const remaining = uncollectedSampleOrder(progress.cohorts, progress.fetchedPuuids);
  if (stop === "complete" && progress.listingComplete && progress.cohorts.length > 0 && remaining.length === 0) {
    progress.passCount += 1;
    progress.nextPlayer = 0;
    progress.fetchedPuuids = { TW2: [], NA1: [] };
    progress.listingComplete = false;
    progress.openCursors = [];
    progress.cohorts = [];
  }
  return progress;
}

/**
 * Mark only players whose match downloads finished this run.
 * `playersFetched` counts completed players from the start of `order`.
 * A player stopped mid-download is not included.
 */
export function recordCompletedPlayers(
  fetchedPuuids: { TW2: string[]; NA1: string[] },
  order: readonly SampledPlayer[],
  playersFetched: number,
): { TW2: string[]; NA1: string[] } {
  const fetched = {
    TW2: new Set(fetchedPuuids.TW2),
    NA1: new Set(fetchedPuuids.NA1),
  };
  for (const player of order.slice(0, Math.max(0, playersFetched))) {
    if (player.server === "TW2" || player.server === "NA1") fetched[player.server].add(player.puuid);
  }
  return { TW2: [...fetched.TW2], NA1: [...fetched.NA1] };
}

export function progressToClusters(progress: CollectionProgress): Map<string, ClusterTotals> {
  const map = new Map<string, ClusterTotals>();
  for (const cluster of progress.clusters) {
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
      players: {
        TW2: new Set(cluster.players.TW2 ?? []),
        KR: new Set(cluster.players.KR ?? []),
        NA1: new Set(cluster.players.NA1 ?? []),
      },
    });
  }
  return map;
}

export function syncClusters(progress: CollectionProgress, clusters: Map<string, ClusterTotals>): void {
  progress.clusters = [...clusters.values()].map((cluster) => ({
    key: cluster.key,
    carryId: cluster.carryId,
    signatureType: cluster.signatureType,
    signatureId: cluster.signatureId,
    servers: cluster.servers,
    players: {
      TW2: [...cluster.players.TW2],
      KR: [...cluster.players.KR],
      NA1: [...cluster.players.NA1],
    },
  }));
}

/** Updates exact placement stats. Keeps only a small board sample for item and augment text. */
export function recordBoard(clusters: Map<string, ClusterTotals>, sample: CountedBoard[], board: CountedBoard): void {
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
  existing.players[board.server].add(board.puuid);
  stats.uniquePlayers = Math.max(stats.uniquePlayers, existing.players[board.server].size);
  clusters.set(board.clusterKey, existing);
  const kept = sample.reduce((count, item) => count + (item.clusterKey === board.clusterKey ? 1 : 0), 0);
  if (kept < SAMPLE_BOARDS_PER_CLUSTER) sample.push(board);
}
