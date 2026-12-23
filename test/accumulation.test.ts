import assert from "node:assert/strict";
import test from "node:test";
import {
  appendCollectedMatch,
  emptyAccumulated,
  seedAccumulatedFromPublished,
  shouldKeepPreviousAccumulated,
  totalObservedGames,
  accumulatedToClusters,
  syncAccumulatedFromClusters,
  type AccumulatedCollection,
  type StoredBoard,
} from "../pipeline/accumulation";
import {
  emptyProgress,
  finishPassIfComplete,
  recordCompletedPlayers,
  uncollectedSampleOrder,
} from "../pipeline/collection-progress";
import { fetchRecentMatches, type CountedBoard, type RankedCohort, type RiotClient } from "../pipeline/riot";
import type { Dataset } from "../src/domain/types";

function board(partial: Partial<CountedBoard> & Pick<CountedBoard, "clusterKey" | "placement">): CountedBoard {
  return {
    server: "NA1",
    puuid: "player-1",
    carryId: "DA_19_Ahri",
    signatureType: "trait",
    signatureId: "DA_KDA19",
    units: [],
    augmentIds: [],
    carryItemNames: [],
    ...partial,
  };
}

function publishedSeed(): Dataset {
  return {
    meta: {
      isSample: false,
      disclaimer: "",
      generatedAt: "2026-12-22T23:10:10.774Z",
      source: "riot",
      rankFilter: "DIAMOND+",
      servers: ["TW2", "NA1"],
      observedGames: { TW2: 2, KR: 0, NA1: 2 },
      patch: {
        label: "19.2b",
        setId: "TFTSet19",
        setName: "稜鏡巡演",
        gameVersion: "TFT Set 19",
        gameVersionUnchanged: true,
        balanceCutoff: "2026-12-18T10:00:00.000Z",
        windowStart: "2026-12-18T10:00:00.000Z",
        windowEnd: null,
        note: "",
      },
      scoring: {
        formula: "",
        shrinkPriorGames: 24,
        minGamesDefault: 20,
        serverMinGames: 80,
        serverGap: 0.08,
        stealMaxPickRate: 0.01,
        stealMinGames: 50,
        stealAboveSd: 0.45,
      },
    },
    comps: [
      {
        id: "kda-ahri",
        name: "K/DA・阿璃",
        clusterKey: "DA_19_Ahri|trait:DA_KDA19",
        trend: "steady",
        carry: { id: "DA_19_Ahri", name: "阿璃", icon: null },
        signature: {
          type: "trait",
          id: "DA_KDA19",
          name: "K/DA",
          exclusive: false,
          blurb: "",
          icon: "",
        },
        servers: {
          TW2: { games: 2, wins: 1, top4: 2, placementSum: 4, uniquePlayers: 2 },
          KR: { games: 0, wins: 0, top4: 0, placementSum: 0, uniquePlayers: 0 },
          NA1: { games: 2, wins: 0, top4: 1, placementSum: 10, uniquePlayers: 2 },
        },
        board: [],
        traits: [],
        carryItems: [],
        augments: { pattern: "未分類", entries: [] },
        transitions: [],
        itemSets: [],
        commitNote: "",
      },
    ],
  };
}

function applyHour(
  store: AccumulatedCollection,
  matches: { server: "TW2" | "NA1"; matchId: string; boards: CountedBoard[] }[],
): AccumulatedCollection {
  const next = structuredClone(store);
  const clusters = accumulatedToClusters(next);
  const sample: StoredBoard[] = next.sampleBoards.map((item) => ({ ...item }));
  for (const match of matches) {
    appendCollectedMatch(next, clusters, sample, match.server, match.matchId, match.boards);
  }
  syncAccumulatedFromClusters(next, clusters, sample);
  return next;
}

test("hourly accumulation keeps old matches and adds the new hour on top", () => {
  const first = applyHour(emptyAccumulated("2026-12-18T10:00:00.000Z"), [
    {
      server: "NA1",
      matchId: "NA1_1",
      boards: [board({ clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 1, puuid: "a" })],
    },
  ]);
  assert.equal(first.collectedMatchCount, 1);
  assert.equal(totalObservedGames(first), 1);
  assert.equal(first.clusters[0]?.servers.NA1.wins, 1);

  const second = applyHour(first, [
    {
      server: "TW2",
      matchId: "TW2_2",
      boards: [board({ server: "TW2", clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 3, puuid: "b" })],
    },
  ]);
  assert.equal(second.collectedMatchCount, 2);
  assert.deepEqual(second.seenMatchIds.NA1, ["NA1_1"]);
  assert.deepEqual(second.seenMatchIds.TW2, ["TW2_2"]);
  assert.equal(totalObservedGames(second), 2);
  assert.equal(second.clusters[0]?.servers.NA1.games, 1);
  assert.equal(second.clusters[0]?.servers.TW2.games, 1);
  assert.equal(second.clusters[0]?.servers.NA1.wins, 1);
});

test("duplicate match ids are not double-counted on a later hourly run", () => {
  const first = applyHour(emptyAccumulated(), [
    {
      server: "NA1",
      matchId: "NA1_9",
      boards: [board({ clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 1 })],
    },
  ]);
  const replay = applyHour(first, [
    {
      server: "NA1",
      matchId: "NA1_9",
      boards: [board({ clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 1 })],
    },
    {
      server: "NA1",
      matchId: "NA1_10",
      boards: [board({ clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 4, puuid: "c" })],
    },
  ]);
  assert.equal(replay.collectedMatchCount, 2);
  assert.deepEqual(replay.seenMatchIds.NA1, ["NA1_9", "NA1_10"]);
  assert.equal(totalObservedGames(replay), 2);
  assert.equal(replay.clusters[0]?.servers.NA1.games, 2);
  assert.equal(replay.clusters[0]?.servers.NA1.wins, 1);
  assert.equal(replay.clusters[0]?.servers.NA1.top4, 2);
});

test("a failed or partial run does not shrink or replace the accumulated data", () => {
  const previous = applyHour(emptyAccumulated(), [
    {
      server: "NA1",
      matchId: "NA1_1",
      boards: [board({ clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 2 })],
    },
    {
      server: "TW2",
      matchId: "TW2_1",
      boards: [board({ server: "TW2", clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 1 })],
    },
  ]);
  const empty = emptyAccumulated();
  const smaller = applyHour(emptyAccumulated(), [
    {
      server: "NA1",
      matchId: "NA1_99",
      boards: [board({ clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 8 })],
    },
  ]);
  const partial = applyHour(previous, [
    {
      server: "NA1",
      matchId: "NA1_2",
      boards: [board({ clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 4, puuid: "d" })],
    },
  ]);

  assert.equal(shouldKeepPreviousAccumulated(previous, empty), true);
  assert.equal(shouldKeepPreviousAccumulated(previous, smaller), true);
  assert.equal(shouldKeepPreviousAccumulated(previous, previous), false);
  assert.equal(shouldKeepPreviousAccumulated(previous, partial), false);
  assert.equal(totalObservedGames(partial), 3);
  assert.equal(partial.seenMatchIds.TW2.includes("TW2_1"), true);
});

test("published comps and artifact match ids can seed accumulation without PUUIDs", () => {
  const seeded = seedAccumulatedFromPublished(publishedSeed(), {
    patch: "19.2b",
    generatedAt: "2026-12-22T23:10:10.740Z",
    totalBoards: 4,
    seenMatchIds: ["TW2_474048447", "NA1_5701562354"],
    unitBaselines: {},
    artifacts: {},
  });
  assert.equal(seeded.seededFromPublished, true);
  assert.equal(seeded.rankFilter, "DIAMOND+");
  assert.equal(totalObservedGames(seeded), 4);
  assert.deepEqual(seeded.seenMatchIds.TW2, ["TW2_474048447"]);
  assert.deepEqual(seeded.seenMatchIds.NA1, ["NA1_5701562354"]);
  assert.equal(JSON.stringify(seeded).includes("puuid"), false);

  const next = applyHour(seeded, [
    {
      server: "NA1",
      matchId: "NA1_5701562354",
      boards: [board({ clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 1 })],
    },
    {
      server: "NA1",
      matchId: "NA1_999",
      boards: [board({ clusterKey: "DA_19_Ahri|trait:DA_KDA19", placement: 1, puuid: "new" })],
    },
  ]);
  assert.equal(next.collectedMatchCount, 3);
  assert.equal(totalObservedGames(next), 5);
  assert.equal(next.clusters[0]?.servers.NA1.games, 3);
  assert.equal(next.clusters[0]?.servers.TW2.games, 2);
});

test("the second hourly run continues with the next uncollected players", async () => {
  const cohorts: RankedCohort[] = [
    { server: "NA1", tier: "EMERALD", puuids: ["p1", "p2", "p3", "p4"] },
  ];
  const progress = emptyProgress();
  progress.cohorts = cohorts;
  progress.listingComplete = true;

  const hour1Calls: string[] = [];
  const hour1Client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      hour1Calls.push(url);
      if (url.includes("/ids?")) {
        const puuid = url.includes("/p1/") ? "p1" : url.includes("/p2/") ? "p2" : url.includes("/p3/") ? "p3" : "p4";
        return [`NA1_${puuid}`] as T;
      }
      return { metadata: { match_id: url.split("/").pop() }, info: {} } as T;
    },
  };

  const firstOrder = uncollectedSampleOrder(progress.cohorts, progress.fetchedPuuids);
  assert.deepEqual(
    firstOrder.map((player) => player.puuid),
    ["p1", "p2", "p3", "p4"],
  );
  let hour1Checks = 0;
  const hour1 = await fetchRecentMatches(hour1Client, firstOrder, 8, {
    shouldContinue: () => {
      hour1Checks += 1;
      // Two players finish: each player is one ids call plus one match call, plus the start check.
      return hour1Checks <= 4;
    },
    onMatch: () => {},
  });
  assert.equal(hour1.playersFetched, 2);
  progress.fetchedPuuids = recordCompletedPlayers(progress.fetchedPuuids, firstOrder, hour1.playersFetched);
  progress.nextPlayer = progress.fetchedPuuids.NA1.length;
  assert.deepEqual(progress.fetchedPuuids.NA1, ["p1", "p2"]);

  const secondOrder = uncollectedSampleOrder(progress.cohorts, progress.fetchedPuuids);
  assert.deepEqual(
    secondOrder.map((player) => player.puuid),
    ["p3", "p4"],
  );
  // The old bug sliced this remaining list by nextPlayer and skipped p3/p4.
  assert.deepEqual(
    secondOrder.slice(progress.nextPlayer).map((player) => player.puuid),
    [],
  );

  const hour2Calls: string[] = [];
  const hour2Client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      hour2Calls.push(url);
      if (url.includes("/ids?")) {
        const puuid = url.includes("/p3/") ? "p3" : "p4";
        return [`NA1_${puuid}`] as T;
      }
      return { metadata: { match_id: url.split("/").pop() }, info: {} } as T;
    },
  };
  const hour2 = await fetchRecentMatches(hour2Client, secondOrder, 8, {
    shouldContinue: () => true,
    onMatch: () => {},
  });
  assert.equal(hour2.stop, "complete");
  assert.equal(hour2.playersFetched, 2);
  assert.equal(hour2Calls.some((url) => url.includes("/by-puuid/p1/")), false);
  assert.equal(hour2Calls.some((url) => url.includes("/by-puuid/p2/")), false);
  assert.equal(hour2Calls.some((url) => url.includes("/by-puuid/p3/")), true);
  assert.equal(hour2Calls.some((url) => url.includes("/by-puuid/p4/")), true);
  progress.fetchedPuuids = recordCompletedPlayers(progress.fetchedPuuids, secondOrder, hour2.playersFetched);
  assert.deepEqual(progress.fetchedPuuids.NA1, ["p1", "p2", "p3", "p4"]);
});

test("a player stopped mid-download is not marked fetched and unfinished matches stay unseen", async () => {
  const cohorts: RankedCohort[] = [{ server: "NA1", tier: "EMERALD", puuids: ["p1", "p2"] }];
  const order = uncollectedSampleOrder(cohorts, { TW2: [], NA1: [] });
  let checks = 0;
  const client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      if (url.includes("/ids?")) return ["NA1_m1", "NA1_m2"] as T;
      return { info: {} } as T;
    },
  };
  const partial = await fetchRecentMatches(client, order, 8, {
    shouldContinue: () => {
      checks += 1;
      return checks <= 2;
    },
    onMatch: () => {},
  });
  assert.equal(partial.stop, "time");
  assert.equal(partial.playersFetched, 0);
  assert.deepEqual(partial.seenMatchIds.NA1, ["NA1_m1"]);
  const fetched = recordCompletedPlayers({ TW2: [], NA1: [] }, order, partial.playersFetched);
  assert.deepEqual(fetched.NA1, []);
  const resumeOrder = uncollectedSampleOrder(cohorts, fetched);
  assert.deepEqual(
    resumeOrder.map((player) => player.puuid),
    ["p1", "p2"],
  );
});

test("finishPassIfComplete resets pass cursors when order is exhausted and preserves seenMatchIds", () => {
  const progress = emptyProgress("2026-12-18T10:00:00.000Z");
  progress.listingComplete = true;
  progress.cohorts = [{ server: "NA1", tier: "EMERALD", puuids: ["p1", "p2"] }];
  progress.fetchedPuuids = { TW2: [], NA1: ["p1", "p2"] };
  progress.seenMatchIds = { TW2: [], NA1: ["NA1_1"] };
  progress.nextPlayer = 2;

  assert.equal(uncollectedSampleOrder(progress.cohorts, progress.fetchedPuuids).length, 0);

  // Even when a pass finishes on time-stop vs complete, only complete resets; when order === [] it passes "complete".
  finishPassIfComplete(progress, "complete");
  assert.equal(progress.passCount, 1);
  assert.equal(progress.listingComplete, false);
  assert.deepEqual(progress.cohorts, []);
  assert.deepEqual(progress.fetchedPuuids, { TW2: [], NA1: [] });
  assert.equal(progress.nextPlayer, 0);
  assert.deepEqual(progress.seenMatchIds.NA1, ["NA1_1"]);
});
