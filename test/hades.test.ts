import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { activeTraits, UNITS } from "../src/domain/catalog";
import { clusterBoard, pickCarry, scoreItemForCarry } from "../src/domain/cluster";
import { LOW_SAMPLE_BELOW } from "../src/domain/score";
import {
  compositeScore,
  equalWeight,
  patternFrom,
  pickRate,
  serverCallouts,
  serverWinRate,
  shrinkScore,
  tierForRank,
} from "../src/domain/score";
import type { ReferenceData } from "../src/domain/reference";
import type { ServerId, ServerStats } from "../src/domain/types";
import { buildView, rawTier } from "../src/domain/view";
import {
  MIN_ARTIFACT_SAMPLE,
  buildArtifactCatalog,
  buildHeroArtifactIndex,
  filterHoldersByComp,
  matchesArtifactSearch,
  type ArtifactGuidesDoc,
  type ArtifactStatsDoc,
} from "../src/domain/artifacts";
import { compareViewComps } from "../src/domain/compare";
import { loadReference, peekReference, resetDataCache } from "../src/domain/dataCache";
import { readFavoriteIds, toggleFavoriteId, writeFavoriteIds } from "../src/domain/favorites";
import { mergeSameSignatureComps } from "../src/domain/mergeComps";
import {
  createArtifactAccumulator,
  finalizeArtifactStats,
  recordMatchArtifacts,
} from "../pipeline/artifact-aggregator";
import { buildSampleDataset } from "../pipeline/sample";
import { PATCH_19_1C, forecastComp } from "../src/domain/forecast";
import { COLLAB_GROUPS, SONA_NAME, distinguishingChampions, matchingGroups, recommendTransitions } from "../src/domain/collab";
import { compMatches, relatedComps } from "../src/domain/search";
import { formatHash, parseHash } from "../src/state";
import { formatCutoff, rankFloorLabel } from "../src/domain/format";
import { augmentPriority, compTempo, compTrend, compBoardToBuilderUnits,
  computeBuilderTraits, formatBuilderUnits, parseBuilderUnits, recommendCompsByOpener } from "../src/domain/guide";
import {
  deriveRoleItemRecommendations,
  findCuratedGuide,
  itemLabelMap,
  layoutBoard,
  localizeItem,
  mergeDisplayedComp,
} from "../src/domain/liveBoard";
import { SET19_UNLOCKS, unlockConditionFor } from "../src/domain/unlocks";
import { SET19_POOL_SIZES, SET19_SHOP_ODDS, rollHitProbability } from "../src/domain/odds";
import { decodePlannerCode, encodeHadesCode } from "../src/domain/plannerCode";
import {
  COLLECTION_SERVERS,
  CatalogMissingError,
  DEFAULT_LISTING_BUDGET_MS,
  DEFAULT_RUN_BUDGET_MS,
  GITHUB_ACTIONS_JOB_LIMIT_MS,
  HOURLY_JOB_LIMIT_MS,
  RiotAuthError,
  RiotRateLimitError,
  aggregateBoards,
  boardsFromMatch,
  fetchRecentMatches,
  isCompleteCollection,
  listEmeraldPlusCohorts,
  listStratifiedCohorts,
  parseTierQuotas,
  planSampleOrder,
  rankFilterForCollectedPlayers,
  PLATFORMS,
  catalogFromCdragon,
  catalogFromReference,
  createRiotClient,
  inPatchWindow,
  resolveMaxPlayers,
  takeNew,
  type GameCatalog,
  type RiotClient,
} from "../pipeline/riot";

const dataset = buildSampleDataset();
const all = buildView(dataset, "all");

function byId(id: string) {
  const comp = all.ranked.find((item) => item.comp.id === id);
  assert.ok(comp, id);
  return comp;
}

test("composite uses the published weights", () => {
  assert.equal(compositeScore(0.5, 0.125), 45);
  assert.ok(Math.abs(compositeScore(0.6, 0.2) - 60) < 1e-9);
});

test("server rates are equal-weighted, not pooled by games", () => {
  const servers = {
    TW2: { games: 10, wins: 10, top4: 10, placementSum: 10, uniquePlayers: 1 },
    KR: { games: 1000, wins: 0, top4: 0, placementSum: 8000, uniquePlayers: 1 },
    NA1: { games: 10, wins: 5, top4: 5, placementSum: 40, uniquePlayers: 1 },
  } satisfies Record<ServerId, ServerStats>;
  assert.equal(equalWeight(servers, serverWinRate), 0.75);
  const pooled = 15 / 1020;
  assert.notEqual(equalWeight(servers, serverWinRate), pooled);
});

test("every sample comp has recommended item sets for three roles", () => {
  for (const comp of dataset.comps) {
    for (const role of ["主C", "主坦", "副C"] as const) {
      const sets = comp.itemSets.filter((itemSet) => itemSet.role === role);
      assert.ok(sets.length >= 1, `${comp.id} ${role}`);
    }
    for (const itemSet of comp.itemSets) {
      assert.equal(itemSet.items.length, 3, comp.id);
      assert.ok(itemSet.wins <= itemSet.games && itemSet.games > 0, comp.id);
      assert.ok(comp.board.some((unit) => unit.id === itemSet.unitId), `${comp.id} ${itemSet.unitId}`);
      assert.ok(itemSet.items.every((item) => item.icon.startsWith("items/DA_")), itemSet.items[0]?.name);
    }
    if (comp.id === "spark-jinx") {
      assert.equal(comp.itemSets.filter((itemSet) => itemSet.role === "主C").length, 2);
      assert.ok(comp.itemSets.some((itemSet) => itemSet.games < LOW_SAMPLE_BELOW));
      assert.ok(comp.itemSets.filter((itemSet) => itemSet.role === "主C").every((itemSet) => itemSet.unitId === "jinx"));
    }
  }
});

test("shrink pulls a tiny sample harder than a large one", () => {
  const tiny = shrinkScore(80, 28, 55);
  const large = shrinkScore(80, 800, 55);
  assert.ok(tiny < large);
  assert.ok(tiny > 55);
  assert.ok(large > 78);
});

test("sample data is labeled and internally consistent", () => {
  assert.equal(dataset.meta.isSample, true);
  assert.equal(dataset.meta.rankFilter, "DIAMOND+");
  assert.equal(rankFloorLabel("EMERALD+"), "翡翠以上");
  assert.equal(rankFloorLabel("DIAMOND+"), "鑽石以上");
  assert.match(dataset.meta.disclaimer, /示範數據/);
  assert.equal(dataset.meta.servers.join(","), "TW2,KR,NA1");
  assert.equal(dataset.meta.patch.gameVersionUnchanged, true);
  assert.ok(dataset.meta.patch.balanceCutoff);
  for (const comp of dataset.comps) {
    for (const server of dataset.meta.servers) {
      const stats = comp.servers[server];
      assert.ok(stats.wins <= stats.top4 && stats.top4 <= stats.games, comp.id);
      assert.ok(stats.uniquePlayers <= stats.games, comp.id);
      const average = stats.placementSum / stats.games;
      assert.ok(average >= 1 && average <= 8, `${comp.id} ${server}`);
    }
    assert.equal(
      comp.augments.pattern,
      patternFrom(comp.augments.entries.map((entry) => entry.category)),
      comp.id,
    );
    assert.match(comp.signature.icon, comp.signature.type === "trait" ? /^traits\// : /^augments\//);
    assert.match(comp.carry.icon ?? "", /^champions\/DA_/);
    const cells = new Set<string>();
    for (const unit of comp.board) {
      assert.equal(typeof unit.row, "number", comp.id);
      assert.equal(typeof unit.col, "number", comp.id);
      assert.ok((unit.row ?? -1) >= 0 && (unit.row ?? 9) <= 3);
      assert.ok((unit.col ?? -1) >= 0 && (unit.col ?? 9) <= 6);
      const cell = `${unit.row}:${unit.col}`;
      assert.equal(cells.has(cell), false, `${comp.id} ${cell}`);
      cells.add(cell);
    }
    const early = comp.transitions.find((transition) => transition.stage === "前期");
    assert.ok(early, comp.id);
    for (const unit of early.units) assert.ok(unit.cost <= 3, `${comp.id} ${unit.name}`);
    assert.ok(activeTraits(early.units.map((unit) => ({ id: unit.id, stars: unit.stars }))).length >= 1);
    if (comp.signature.type === "trait") {
      const low = Object.values(UNITS).filter(
        (unit) => unit.traits.includes(comp.signature.id) && unit.cost <= 2,
      );
      if (low.length > 0) {
        const present = low.filter((unit) => early.units.some((placed) => placed.id === unit.id));
        assert.ok(present.length >= Math.min(2, low.length), comp.id);
      }
    }
  }
});

test("tiers are relative and the lucky sample is kept out of S", () => {
  for (const tier of ["S", "A", "B", "C"] as const) {
    assert.ok(all.tiers[tier].length > 0, tier);
  }
  const seraphine = byId("indie-seraphine");
  assert.equal(seraphine.lowSample, true);
  assert.equal(rawTier(dataset, "indie-seraphine", "all"), "A");
  assert.notEqual(seraphine.tier, "S");
  assert.equal(buildView(dataset, "loose").ranked.some((comp) => comp.comp.id === "indie-seraphine"), false);
  assert.equal(all.ranked.some((comp) => comp.comp.id === "mariachi-nidalee"), false);
  assert.ok(buildView(dataset, "strict").ranked.length < all.ranked.length);
  assert.equal(tierForRank(0, 15), "S");
  assert.equal(tierForRank(14, 15), "C");
});

test("two Jinx lines differ by trait versus exclusive augment", () => {
  const spark = byId("spark-jinx");
  const encore = byId("encore-jinx");
  assert.equal(spark.comp.carry.id, encore.comp.carry.id);
  assert.equal(spark.comp.signature.type, "trait");
  assert.equal(encore.comp.signature.type, "augment");
  assert.equal(encore.comp.signature.exclusive, true);
  assert.notEqual(spark.comp.clusterKey, encore.comp.clusterKey);
});

test("server callouts need an 8 point gap and enough games on both sides", () => {
  assert.equal(byId("spark-jinx").callout.labeled, null);
  assert.equal(byId("pentakill-kayle").callout.labeled, null);
  assert.equal(byId("truedmg-yasuo").callout.labeled, null);
  assert.equal(byId("beach-syndra").callout.labeled, null);
  assert.ok((byId("beach-syndra").callout.suppressed?.gap ?? 0) > 0.08);
  const direct = serverCallouts({
    TW2: { games: 100, wins: 10, top4: 50, placementSum: 400, uniquePlayers: 10 },
    KR: { games: 100, wins: 10, top4: 57, placementSum: 400, uniquePlayers: 10 },
    NA1: { games: 100, wins: 10, top4: 52, placementSum: 400, uniquePlayers: 10 },
  });
  assert.equal(direct.labeled, null);
});

test("steal section is low pick, high score, and at least 50 games", () => {
  const ids = all.steal.map((comp) => comp.comp.id).sort();
  assert.deepEqual(ids, ["rb-mel"]);
  for (const comp of all.steal) {
    assert.ok(comp.pickRate < 0.01);
    assert.ok(comp.games >= 50);
    assert.ok(comp.uniquePlayers > 0);
  }
  assert.equal(buildView(dataset, "strict").steal.some((comp) => comp.comp.id === "edm-vi"), false);
  assert.equal(buildView(dataset, "steady").steal.some((comp) => comp.comp.id === "rb-mel"), true);
});

test("pick rate is the equal-weight of per-server rates", () => {
  const comp = dataset.comps.find((item) => item.id === "edm-vi");
  assert.ok(comp);
  const manual =
    (comp.servers.TW2.games / 8400 + comp.servers.NA1.games / 7200) / 2;
  assert.equal(pickRate(comp.servers, dataset.meta.observedGames), manual);
  assert.ok(manual < 0.01);
});

test("clustering keeps flex units together and splits an exclusive augment", () => {
  const jinx = (items: number, extra: { id: string; cost: number; traitIds: string[] }[]) =>
    clusterBoard({
      units: [
        { id: "jinx", cost: 4, stars: 2, itemCount: items, traitIds: ["ionic", "hitmaker"] },
        { id: "elise", cost: 1, stars: 2, itemCount: 0, traitIds: ["ionic"] },
        ...extra.map((unit) => ({ ...unit, stars: 2, itemCount: 0 })),
      ],
      traitsActive: [{ id: "ionic", kind: "band", unique: false, tier: 1, unitCount: 3 }],
      augments: [],
    });
  const a = jinx(3, [{ id: "sett", cost: 1, traitIds: ["heart"] }]);
  const b = jinx(3, [{ id: "lulu", cost: 2, traitIds: ["hyper"] }]);
  assert.equal(a.key, b.key);
  const exclusive = clusterBoard({
    units: [{ id: "jinx", cost: 4, stars: 2, itemCount: 3, traitIds: ["ionic", "hitmaker"] }],
    traitsActive: [{ id: "ionic", kind: "band", unique: false, tier: 2, unitCount: 5 }],
    augments: [{ id: "pow-encore", exclusiveTo: "jinx" }],
  });
  assert.equal(exclusive.signature.type, "augment");
  assert.notEqual(exclusive.key, a.key);
  const carry = pickCarry([
    { id: "vi", cost: 5, stars: 1, itemCount: 0, traitIds: ["edm"] },
    { id: "jinx", cost: 4, stars: 2, itemCount: 3, traitIds: ["ionic"] },
  ]);
  assert.equal(carry.id, "jinx");
});

test("b-patch cutoff ignores game_version and drops earlier matches", () => {
  const patch = { balanceCutoff: "2026-12-02T10:00:00.000Z", windowEnd: null };
  assert.equal(inPatchWindow(Date.parse("2026-12-02T09:59:00.000Z"), patch), false);
  assert.equal(inPatchWindow(Date.parse("2026-12-02T10:00:00.000Z"), patch), true);
  const catalog: GameCatalog = {
    setId: "test",
    units: {
      TFT_Jinx: { id: "TFT_Jinx", name: "吉茵珂絲", cost: 4, traits: ["ionic"], icon: null },
    },
    traits: {
      ionic: { id: "ionic", name: "離子火花", breakpoints: [3], unique: false, kind: "band" },
    },
    exclusiveAugments: {},
  };
  const match = {
    info: {
      game_datetime: Date.parse("2026-12-02T12:00:00.000Z"),
      queue_id: 1100,
      participants: [
        {
          puuid: "diamond",
          placement: 1,
          augments: [],
          traits: [{ name: "ionic", num_units: 3, tier_current: 1 }],
          units: [{ character_id: "TFT_Jinx", itemNames: ["a", "b", "c"], tier: 2 }],
        },
        {
          puuid: "gold",
          placement: 8,
          units: [{ character_id: "TFT_Jinx", itemNames: ["a", "b", "c"], tier: 2 }],
        },
      ],
    },
  };
  const counted = boardsFromMatch(match, "TW2", new Set(["diamond"]), catalog, patch);
  assert.equal(counted.length, 1);
  assert.equal(counted[0]?.placement, 1);
  assert.equal(
    boardsFromMatch(
      { info: { ...match.info, game_datetime: Date.parse("2026-12-01T00:00:00.000Z") } },
      "TW2",
      new Set(["diamond"]),
      catalog,
      patch,
    ).length,
    0,
  );
  assert.equal(boardsFromMatch({ info: { ...match.info, queue_id: 1090 } }, "KR", new Set(["diamond"]), catalog, patch).length, 0);
  const totals = aggregateBoards(counted);
  assert.equal(totals.get(counted[0]!.clusterKey)?.servers.TW2.wins, 1);
  assert.equal(totals.get(counted[0]!.clusterKey)?.servers.TW2.uniquePlayers, 1);
});

test("remote catalog refuses a missing set and reads breakpoints", () => {
  assert.throws(
    () => catalogFromCdragon({ setData: [{ mutator: "TFTSet16", champions: [], traits: [] }] }, "TFTSet19"),
    CatalogMissingError,
  );
  const catalog = catalogFromCdragon(
    {
      setData: [
        {
          mutator: "TFTSet19",
          champions: [
            { apiName: "TFT19_Jinx", name: "吉茵珂絲", cost: 4, traits: ["離子火花"] },
            { apiName: "TFT19_Only", name: "獨奏", cost: 5, traits: ["獨立"] },
          ],
          traits: [
            { apiName: "ionic", name: "離子火花", effects: [{ minUnits: 3 }, { minUnits: 5 }] },
            { apiName: "indie", name: "獨立", effects: [{ minUnits: 1 }] },
          ],
        },
      ],
    },
    "TFTSet19",
  );
  assert.deepEqual(catalog.traits.ionic?.breakpoints, [3, 5]);
  assert.equal(catalog.traits.indie?.unique, true);
  assert.equal(catalog.units.TFT19_Jinx?.traits[0], "ionic");
});

test("a rejected key fails before any dataset write", async () => {
  const client = createRiotClient("not-a-real-key", async () => new Response("no", { status: 401 }));
  await assert.rejects(() => client.getJson("https://example.invalid/tft"), RiotAuthError);
});

test("match ids are not fetched twice", () => {
  const seen = new Set<string>();
  assert.equal(takeNew(seen, "KR_1"), true);
  assert.equal(takeNew(seen, "KR_1"), false);
});

test("generate without a key keeps the existing json", () => {
  const tsx = "node_modules/.bin/tsx";
  const wrote = spawnSync(tsx, ["pipeline/generate.ts", "--sample"], { encoding: "utf8" });
  assert.equal(wrote.status, 0, wrote.stderr);
  const before = readFileSync("public/data/comps.json", "utf8");
  const referenceBefore = readFileSync("public/data/reference.json", "utf8");
  const kept = spawnSync(tsx, ["pipeline/generate.ts"], {
    encoding: "utf8",
    env: { ...process.env, RIOT_API_KEY: "" },
  });
  assert.equal(kept.status, 0, kept.stderr);
  assert.match(kept.stdout, /保留/);
  assert.equal(readFileSync("public/data/comps.json", "utf8"), before);
  assert.equal(readFileSync("public/data/reference.json", "utf8"), referenceBefore);
  const parsed = JSON.parse(before) as { meta: { isSample: boolean }; comps: unknown[] };
  assert.equal(parsed.meta.isSample, true);
  assert.equal(parsed.comps.length, dataset.comps.length);
});

test("the data page route stays on one hash", () => {
  assert.deepEqual(parseHash("#/data"), { name: "data", section: "champions", q: "", collab: [] });
  assert.deepEqual(parseHash("#/data?s=true-damage"), { name: "data", section: "true-damage", q: "", collab: [] });
  assert.deepEqual(parseHash("#/data?s=nope"), { name: "data", section: "champions", q: "", collab: [] });
  assert.equal(formatHash({ name: "data", section: "champions" }), "#/data");
  assert.equal(formatHash({ name: "data", section: "items" }), "#/data?s=items");
  assert.deepEqual(parseHash("#/?f=strict"), { name: "home", filter: "strict", q: "" });
  assert.deepEqual(parseHash("#/", "loose"), { name: "home", filter: "loose", q: "" });
  assert.equal(formatHash({ name: "comp", id: "spark-jinx", filter: "loose" }), "#/comp/spark-jinx?f=loose");
  assert.deepEqual(parseHash("#/forecast"), { name: "forecast" });
  assert.equal(formatHash({ name: "forecast" }), "#/forecast");
  const collabHash = formatHash({ name: "data", section: "collab", collab: ["塔里克", "卡蜜兒"] });
  const collabRoute = parseHash(collabHash);
  assert.equal(collabRoute.name, "data");
  if (collabRoute.name === "data") {
    assert.deepEqual(collabRoute.collab, ["塔里克", "卡蜜兒"]);
    assert.equal(collabRoute.section, "collab");
  }
});

test("collab lookup uses only the 40 groups and does not treat Sona as a clue", () => {
  assert.equal(COLLAB_GROUPS.length, 40);
  assert.equal(COLLAB_GROUPS.every((group) => group.champions.length === 5 || group.champions.length === 6), true);
  assert.equal(COLLAB_GROUPS.some((group) => group.champions.includes(SONA_NAME)), false);
  assert.equal(matchingGroups([]).length, 40);
  assert.equal(matchingGroups(["索娜"]).length, 40);
  const taric = matchingGroups(["塔里克"]);
  assert.ok(taric.length > 1);
  const locked = matchingGroups(["塔里克", "卡蜜兒"]);
  assert.equal(locked.length, 1);
  assert.equal(locked[0]?.id, 1);
  assert.deepEqual(locked[0]?.champions, ["塔里克", "卡蜜兒", "伊澤瑞爾", "姍娜", "泰貝爾", "蒙多醫生"]);
  const splits = distinguishingChampions(taric, ["塔里克"]);
  assert.ok(splits.length > 0);
  assert.equal(splits.some((item) => item.name === "塔里克" || item.name === SONA_NAME), false);
  assert.equal(splits.every((item) => item.count < taric.length), true);
  const traits = new Map<string, string[]>([
    ["姍娜", ["True Damage", "金曲製造機"]],
    ["伊澤瑞爾", ["心鋼之聲"]],
  ]);
  const tips = recommendTransitions(
    locked[0]!.champions,
    traits,
    [
      { id: "a", name: "甲", units: ["姍娜", "別人"], traits: ["True Damage"] },
      { id: "b", name: "乙", units: ["沒有"], traits: ["搖滾樂"] },
    ],
  );
  assert.equal(tips[0]?.id, "a");
  assert.deepEqual(tips[0]?.sharedUnits, ["姍娜"]);
  assert.equal(tips.some((tip) => tip.id === "b"), false);
  assert.equal(compMatches(dataset.comps[0]!, dataset.comps[0]!.carry.name), true);
  const related = relatedComps(
    ["吉茵珂絲", "希瓦娜"],
    [
      { id: "self", name: "自己", units: ["吉茵珂絲", "希瓦娜"] },
      { id: "other", name: "別套", units: ["吉茵珂絲", "希瓦娜", "姍娜"] },
      { id: "weak", name: "少", units: ["吉茵珂絲"] },
    ],
    "self",
  );
  assert.deepEqual(related.map((comp) => comp.id), ["other"]);
});

test("the reference file fills DataTFT facts without inventing a missing trait", () => {
  const data = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as {
    source: { datatft: { version: string } };
    champions: { id: string; name: string; cost: number; traits: string[] }[];
    items: { id: string; name: string; recipe: string[]; effect: string | null }[];
    traits: { id: string; name: string; breakpoints: { level: string; effect: string }[] | null }[];
    augments: { name: string; tier: string | null; description: string }[];
    augmentRewards: { available: boolean; sections: { title: string; groups: { rows: string[][] }[]; lists: unknown[] }[] };
    traitRewards: { sections: { title: string; groups: unknown[]; note: string }[] };
    trueDamageRewards: { available: boolean; currency: string; rows: string[][] };
  };
  assert.equal(data.source.datatft.version, "19.1");
  const jinx = data.champions.find((row) => row.id === "DA_Jinx19");
  assert.deepEqual(jinx?.traits, ["Ionic Spark", "金曲製造機"]);
  const costs = new Map<number, number>();
  for (const champion of data.champions) costs.set(champion.cost, (costs.get(champion.cost) ?? 0) + 1);
  assert.deepEqual([...costs.entries()], [[1, 15], [2, 18], [3, 16], [4, 22], [5, 19], [7, 4]]);
  const edge = data.items.find((row) => row.id === "DA_InfinityEdge");
  assert.deepEqual(edge?.recipe, ["暴風之劍", "格鬥手套"]);
  assert.match(edge?.effect ?? "", /精準/);
  const damage = data.traits.find((row) => row.id === "DA_TrueDamage19");
  assert.equal(damage?.breakpoints?.[0]?.level, "A面 3");
  assert.match(damage?.breakpoints?.[0]?.effect ?? "", /閃光/);
  assert.equal(data.traits.find((row) => row.name === "神祕樂器")?.breakpoints, null);
  const crown = data.augments.find((row) => row.name === "金曲製造機之冠");
  assert.equal(crown?.tier, "棱彩");
  assert.match(crown?.description ?? "", /姍娜/);
  assert.equal(data.trueDamageRewards.available, true);
  assert.equal(data.trueDamageRewards.currency, "閃光");
  assert.deepEqual(data.trueDamageRewards.rows[0], ["0", "50%", "裝備移除器"]);
  assert.ok(data.trueDamageRewards.rows.some((row) => row[0] === "1000" && row[1] === "50%" && row[2].includes("聖光藍Buff")));
  const thresholds = [...new Set(data.trueDamageRewards.rows.map((row) => row[0]))];
  assert.deepEqual(thresholds, ["0", "30", "60", "100", "150", "225", "300", "400", "500", "600", "800", "1000"]);
  assert.equal(data.augmentRewards.available, true);
  assert.ok(data.augmentRewards.sections.some((section) => section.title === "特性階梯"));
  const refresh = data.augmentRewards.sections.find((section) => section.title === "強化符文刷新機率");
  assert.deepEqual(refresh?.groups[0]?.rows[0], ["白銀", "白銀", "黃金", "18%"]);
  const collab = data.traitRewards.sections.find((section) => section.title === "合作");
  assert.equal(collab?.groups.length, 0);
  assert.match(collab?.note ?? "", /40/);
});

test("formatCutoff uses unambiguous YYYY-MM-DD HH:mm format in Hong Kong time", () => {
  assert.equal(formatCutoff("2026-12-02T10:00:00.000Z"), "2026-12-02 18:00（香港時間）");
});

test("recommendTransitions filters out loose single-unit matches without shared traits", () => {
  const traits = new Map<string, string[]>([
    ["塔里克", ["海灘流行樂"]],
    ["姍娜", ["True Damage", "金曲製造機"]],
  ]);
  const tips = recommendTransitions(
    ["塔里克", "姍娜"],
    traits,
    [
      { id: "loose-unit", name: "無關單卡", units: ["塔里克", "亞索"], traits: ["True Damage"] },
      { id: "loose-trait", name: "僅羈絆重疊", units: ["亞索"], traits: ["True Damage"] },
      { id: "valid", name: "真實傷害", units: ["姍娜", "亞索"], traits: ["True Damage"] },
    ],
  );
  assert.deepEqual(tips.map((tip) => tip.id), ["valid"]);
});

test("all 174 reference items have official effects populated and Giant Slayer has all four stats", () => {
  const data = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as {
    items: { id: string; name: string; effect: string | null }[];
    traits: { id: string; name: string; effect: string | null; breakpoints: unknown }[];
  };
  assert.equal(data.items.filter((item) => !item.effect).length, 0);
  const gs = data.items.find((item) => item.id === "DA_GiantSlayer");
  assert.match(gs?.effect ?? "", /物攻 \+15%.*魔攻 \+15%.*攻速 \+15%.*傷害增幅 \+15%/);
  const mystic = data.traits.find((trait) => trait.id === "DA_MysticInstrument19");
  assert.equal(mystic?.breakpoints, null);
  assert.match(mystic?.effect ?? "", /作曲家/);
});

test("TW2 routes to SEA and local reference catalog resolves both DA_ and TFT19_ unit ids", () => {
  assert.equal(PLATFORMS.TW2.regional, "sea.api.riotgames.com");
  assert.equal(PLATFORMS.KR.regional, "asia.api.riotgames.com");
  assert.equal(PLATFORMS.NA1.regional, "americas.api.riotgames.com");
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as Parameters<typeof catalogFromReference>[0];
  const catalog = catalogFromReference(ref, "TFTSet19");
  assert.equal(catalog.units.DA_Jinx19?.name, "吉茵珂絲");
  assert.equal(catalog.traits.DA_IonicSpark19?.breakpoints[0], 3);
  const patch = { balanceCutoff: "2026-12-02T10:00:00.000Z", windowEnd: null };
  const counted = boardsFromMatch(
    {
      info: {
        game_datetime: Date.parse("2026-12-03T12:00:00.000Z"),
        queue_id: 1100,
        participants: [
          {
            puuid: "p1",
            placement: 2,
            augments: [],
            traits: [{ name: "TFT19_IonicSpark", num_units: 3, tier_current: 1 }],
            units: [{ character_id: "TFT19_Jinx", itemNames: ["a", "b", "c"], tier: 2 }],
          },
        ],
      },
    },
    "TW2",
    new Set(["p1"]),
    catalog,
    patch,
  );
  assert.equal(counted.length, 1);
  assert.equal(counted[0]?.carryId, "DA_Jinx19");
});

test("guide helpers derive tempo, augment priority, trend, and builder serialization", () => {
  const jinxComp = dataset.comps.find((c) => c.id === "spark-jinx")!;
  const tempo = compTempo(jinxComp);
  assert.equal(tempo.label, "快速升 8");
  assert.equal(tempo.steps.length, 4);
  assert.ok(augmentPriority(jinxComp.augments.entries).length >= 1);
  assert.equal(compTrend(62, 60), "up");
  assert.equal(compTrend(58, 60), "down");
  assert.equal(compTrend(60.5, 60), "steady");
  assert.equal(compTrend(60, undefined), "new");
  assert.equal(compMatches(jinxComp, "吉茵珂絲 Ionic"), true);
  assert.equal(compMatches(jinxComp, "吉茵珂絲 不存在關鍵字"), false);
  const encoded = formatBuilderUnits([{ id: "DA_Jinx19", row: 3, col: 0, stars: 2 }]);
  assert.deepEqual(parseBuilderUnits(encoded), [{ id: "DA_Jinx19", row: 3, col: 0, stars: 2 }]);
  assert.deepEqual(parseHash(`#/builder?u=${encodeURIComponent(encoded)}`), { name: "builder", u: encoded, collab: [] });
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as Parameters<typeof computeBuilderTraits>[1];
  const traits = computeBuilderTraits(
    [
      { id: "DA_Jinx19", row: 3, col: 0, stars: 2 },
      { id: "DA_Elise19", row: 0, col: 1, stars: 2 },
      { id: "DA_Annie19", row: 0, col: 2, stars: 2 },
    ],
    ref,
  );
  const spark = traits.find((t) => t.name === "Ionic Spark");
  assert.equal(spark?.count, 3);
  assert.equal(spark?.active, true);
});

test("all 32 Set 19 unlockable champions have official conditions in reference.json and unlocks.ts", () => {
  assert.equal(SET19_UNLOCKS.length, 32);
  const data = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as {
    champions: { id: string; name: string; unlock?: string; unlockLevel?: number | null }[];
  };
  const unlockables = data.champions.filter((c) => Boolean(c.unlock));
  assert.equal(unlockables.length, 32);
  const jinx = unlockConditionFor({ id: "jinx", name: "吉茵珂絲" });
  assert.equal(jinx?.level, 7);
  assert.match(jinx?.condition ?? "", /Ionic Spark/);
  const tdAkali = unlockConditionFor({ id: "akali", name: "阿卡莉" }, ["True Damage"]);
  assert.match(tdAkali?.condition ?? "", /320/);
});

test("team builder supports equipped items, emblem traits, and Collab bonus traits", () => {
  const units = [
    {
      id: "DA_Jinx19",
      row: 3,
      col: 0,
      stars: 2 as const,
      items: ["DA_Deathblade", "DA_GiantSlayer", "DA_KDA19_Emblem"],
    },
    { id: "DA_Sona19", row: 3, col: 1, stars: 2 as const },
    { id: "DA_Elise19", row: 0, col: 1, stars: 2 as const },
  ];
  const encoded = formatBuilderUnits(units);
  assert.match(encoded, /^DA_Jinx19@3,0,2:DA_Deathblade\|DA_GiantSlayer\|DA_KDA19_Emblem;/);
  assert.deepEqual(parseBuilderUnits(encoded), units);

  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as Parameters<typeof computeBuilderTraits>[1];
  const traits = computeBuilderTraits(units, ref, ["索娜", "吉茵珂絲", "伊莉絲"]);
  const kda = traits.find((t) => t.name === "K/DA");
  assert.equal(kda?.count, 1);
  const collab = traits.find((t) => t.name === "合作");
  assert.equal(collab?.count, 3);
  assert.equal(collab?.active, true);
});

test("compBoardToBuilderUnits converts comp board and items to builder format", () => {
  const comps = JSON.parse(readFileSync("public/data/comps.json", "utf8")) as {
    comps: { board: Parameters<typeof compBoardToBuilderUnits>[0] }[];
  };
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as Parameters<typeof compBoardToBuilderUnits>[1];
  const converted = compBoardToBuilderUnits(comps.comps[0]!.board, ref);
  assert.ok(converted.length >= 6);
  const carry = converted.find((u) => u.id === "DA_Jinx19");
  assert.ok(carry);
  assert.ok((carry.items?.length ?? 0) >= 1);
  const roundTrip = parseBuilderUnits(formatBuilderUnits(converted));
  assert.deepEqual(roundTrip, converted);
});

test("Set 19 shop odds, rolling calculator, opener finder, and planner code codec work", () => {
  assert.equal(SET19_SHOP_ODDS.length, 11);
  assert.ok(SET19_POOL_SIZES.some((r) => r.cost === 7 && r.bagSize === 9));
  const roll = rollHitProbability({ level: 8, cost: 4, copiesNeeded: 1, gold: 40, copiesTaken: 0 });
  assert.ok(roll.hitAtLeastTarget > 0.5 && roll.hitAtLeastTarget < 1);
  assert.equal(roll.rolls, 20);

  const code = encodeHadesCode(
    [{ id: "DA_Jinx19", row: 3, col: 0, stars: 2, items: ["DA_InfinityEdge"] }],
    ["塔里克", "卡蜜兒"],
  );
  const decoded = decodePlannerCode(code);
  assert.equal(decoded?.format, "hades");
  assert.equal(decoded?.units[0]?.id, "DA_Jinx19");
  assert.deepEqual(decoded?.collab, ["塔里克", "卡蜜兒"]);

  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as Parameters<typeof recommendCompsByOpener>[2];
  const matches = recommendCompsByOpener(dataset.comps, ["暴風之劍", "格鬥手套"], ref);
  assert.ok(matches.length > 0);
  assert.ok(matches[0]!.craftableCarryItems.includes("無盡之刃"));
});

test("pickCarry prefers offensive carry items over higher-cost tank/utility holders", () => {
  const rakanScore = ["TFT_Item_WarmogsArmor", "TFT_Item_GargoyleStoneplate", "TFT_Item_DragonsClaw"].reduce(
    (s, it) => s + scoreItemForCarry(it),
    0,
  );
  const ahriScore = ["TFT_Item_SpearOfShojin", "TFT_Item_JeweledGauntlet", "TFT_Item_NashorsTooth"].reduce(
    (s, it) => s + scoreItemForCarry(it),
    0,
  );
  const chosen = pickCarry([
    { id: "DA_Rakan19", cost: 7, stars: 2, itemCount: 3, carryScore: rakanScore, traitIds: ["choreographer"] },
    { id: "DA_19_Ahri", cost: 4, stars: 2, itemCount: 3, carryScore: ahriScore, traitIds: ["choreographer", "kda"] },
  ]);
  assert.equal(chosen.id, "DA_19_Ahri");
});

test("DA_ item ids localize and swiftshot tanks stand on the front row", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as Parameters<typeof recommendCompsByOpener>[2];
  const map = itemLabelMap(ref.items);
  assert.equal(localizeItem("DA_InfinityEdge", map), "無盡之刃");
  assert.equal(localizeItem("DA_SpearOfShojin", map), "精進之矛");
  assert.equal(localizeItem("DA_LastWhisper", map), "最後耳語");
  assert.equal(localizeItem("TFT_Item_InfinityEdge", map), "無盡之刃");
  assert.equal(localizeItem("石像鬼盤核", map), "石像鬼磐核");
  assert.equal(localizeItem("無盡之刃", map), "無盡之刃");

  const placed = layoutBoard(
    [
      { id: "DA_Zeri19", name: "婕莉" },
      { id: "DA_Galio19", name: "加里歐" },
      { id: "DA_Bard19", name: "巴德" },
      { id: "DA_Leona19", name: "雷歐娜" },
      { id: "DA_Jax19", name: "賈克斯" },
      { id: "DA_Vi19", name: "菲艾" },
      { id: "DA_DrMundo19", name: "蒙多醫生" },
      { id: "DA_Nunu19", name: "努努和威朗普" },
    ],
    "DA_Zeri19",
  );
  assert.deepEqual(
    placed.filter((unit) => unit.row === 0).map((unit) => unit.name).sort(),
    ["加里歐", "努努和威朗普", "菲艾", "蒙多醫生", "賈克斯", "雷歐娜"].sort(),
  );
  assert.deepEqual(
    placed.filter((unit) => unit.row === 3).map((unit) => unit.name).sort(),
    ["巴德", "婕莉"].sort(),
  );

  const converted = compBoardToBuilderUnits(
    [
      {
        id: "DA_Zeri19",
        name: "婕莉",
        icon: "champions/DA_Zeri19.png",
        row: 3,
        col: 0,
        stars: 2,
        items: ["DA_InfinityEdge", "DA_SpearOfShojin", "DA_LastWhisper"],
      },
    ],
    ref,
  );
  assert.deepEqual(converted[0]?.items, ["DA_InfinityEdge", "DA_SpearOfShojin", "DA_LastWhisper"]);

  const dataset = buildSampleDataset();
  const renamed = dataset.comps.map((comp) => ({
    ...comp,
    carryItems: comp.carryItems.map((item) =>
      item.name === "無盡之刃" ? { ...item, name: "DA_InfinityEdge" } : item,
    ),
  }));
  const matches = recommendCompsByOpener(renamed, ["暴風之劍", "格鬥手套"], ref);
  assert.ok(matches.some((match) => match.craftableCarryItems.includes("無盡之刃")));
  const tagged = {
    ...dataset.comps[0]!,
    board: dataset.comps[0]!.board.map((unit) => ({ ...unit, items: ["DA_SpearOfShojin"] })),
    itemSets: [],
    carryItems: [{ name: "DA_SpearOfShojin", rate: 0.3 }],
  };
  assert.equal(compMatches(tagged, "精進之矛", map), true);
  assert.equal(compMatches(tagged, "精進之矛"), false);

  const guides = [
    {
      carryNames: ["婕莉"],
      signatureNames: ["Ionic Spark"],
      board: [{ id: "wrong", name: "錯", cost: 1, stars: 1 as const, items: [], icon: null, row: 0, col: 0 }],
    },
  ];
  assert.equal(findCuratedGuide(guides, "婕莉", "迅捷先鋒"), undefined);
  assert.equal(findCuratedGuide(guides, "婕莉", "Ionic Spark")?.board?.[0]?.name, "錯");
});

test("an unfinished listing does not replace comps.json, and the commit step restores it", () => {
  assert.equal(isCompleteCollection("complete", "complete"), true);
  for (const listing of ["time", "rate", "cap"] as const) {
    assert.equal(isCompleteCollection(listing, "complete"), false, listing);
  }
  for (const matches of ["time", "rate", "error"] as const) {
    assert.equal(isCompleteCollection("complete", matches), false, matches);
  }
  const workflow = readFileSync(".github/workflows/update-data.yml", "utf8");
  assert.match(workflow, /cron:\s*"\d+ \* \* \* \*"/);
  assert.match(workflow, /timeout-minutes:\s*55/);
  assert.match(workflow, /uses:\s*actions\/cache@v4/);
  assert.match(workflow, /path:\s*\.cache\/collection-progress\.json/);
  assert.doesNotMatch(workflow, /HADES_TIER_QUOTAS/);
  const commitStep = workflow.slice(workflow.indexOf("Commit dataset when it changed"));
  assert.match(commitStep, /\.cache\/\.collection-complete/);
  assert.match(commitStep, /git checkout -- public\/data\/comps\.json/);
  assert.match(commitStep, /data\/accumulated-collection\.json/);
  assert.doesNotMatch(commitStep, /git add.*collection-progress\.json/);
  assert.doesNotMatch(commitStep, /-X theirs/);
  assert.ok(commitStep.indexOf(".cache/.collection-complete") < commitStep.indexOf("git add public/data/comps.json"));
});

test("the saved rank label is emerald only when emerald players were collected", () => {
  assert.equal(rankFilterForCollectedPlayers(0), "DIAMOND+");
  assert.equal(rankFilterForCollectedPlayers(1), "EMERALD+");
  assert.equal(rankFilterForCollectedPlayers(40), "EMERALD+");
});

test("collection is Taiwan and North America only, and other lobby ranks are not counted", () => {
  assert.deepEqual([...COLLECTION_SERVERS], ["TW2", "NA1"]);
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as Parameters<typeof catalogFromReference>[0];
  const catalog = catalogFromReference(ref, "TFTSet19");
  const patch = { balanceCutoff: null, windowEnd: null };
  const counted = boardsFromMatch(
    {
      info: {
        game_datetime: Date.parse("2026-12-03T12:00:00.000Z"),
        queue_id: 1100,
        participants: [
          {
            puuid: "emerald",
            placement: 1,
            augments: [],
            traits: [{ name: "TFT19_IonicSpark", num_units: 3, tier_current: 1 }],
            units: [{ character_id: "TFT19_Jinx", itemNames: ["a", "b", "c"], tier: 2 }],
          },
          {
            puuid: "iron",
            placement: 8,
            augments: [],
            traits: [{ name: "TFT19_IonicSpark", num_units: 3, tier_current: 1 }],
            units: [{ character_id: "TFT19_Jinx", itemNames: ["a", "b", "c"], tier: 2 }],
          },
        ],
      },
    },
    "NA1",
    new Set(["emerald"]),
    catalog,
    patch,
    false,
  );
  assert.deepEqual(counted.map((board) => board.puuid), ["emerald"]);
});

test("sampling has no fixed player cap and leaves time to write the dataset", () => {
  assert.equal(resolveMaxPlayers(undefined), undefined);
  assert.equal(resolveMaxPlayers(""), undefined);
  assert.equal(resolveMaxPlayers("0"), undefined);
  assert.equal(resolveMaxPlayers("40"), 40);
  assert.ok(DEFAULT_RUN_BUDGET_MS < HOURLY_JOB_LIMIT_MS);
  assert.ok(HOURLY_JOB_LIMIT_MS < GITHUB_ACTIONS_JOB_LIMIT_MS);
  assert.ok(HOURLY_JOB_LIMIT_MS - DEFAULT_RUN_BUDGET_MS >= 5 * 60 * 1000);
  assert.ok(DEFAULT_LISTING_BUDGET_MS < DEFAULT_RUN_BUDGET_MS);
});

function leagueFixture(url: string): unknown {
  if (url.includes("/challenger")) return { entries: [{ puuid: "c1" }] };
  if (url.includes("/grandmaster")) return { entries: [{ puuid: "g1" }] };
  if (url.includes("/master")) return { entries: [{ puuid: "m1" }] };
  const match = url.match(/entries\/(DIAMOND|EMERALD)\/(I|II|III|IV)\?page=(\d+)/);
  assert.ok(match, url);
  const page = Number(match[3]);
  if (page > 5) return [];
  return [{ puuid: `${match[1]}-${match[2]}-${page}` }];
}

test("league pages continue past page 4 until an empty page and include emerald", async () => {
  const calls: string[] = [];
  const client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      calls.push(url);
      return leagueFixture(url) as T;
    },
  };
  const listed = await listEmeraldPlusCohorts(client, ["KR"]);
  assert.equal(listed.stopped, "complete");
  const players = listed.cohorts.reduce((sum, cohort) => sum + cohort.puuids.length, 0);
  assert.ok(players > 40, `expected more than 40 players, got ${players}`);
  assert.equal(listed.cohorts.find((cohort) => cohort.tier === "EMERALD")?.puuids.length, 20);
  assert.equal(listed.cohorts.find((cohort) => cohort.tier === "DIAMOND")?.puuids.length, 20);
  assert.equal(calls.filter((url) => url.includes("page=5")).length, 8);
  assert.equal(calls.filter((url) => url.includes("page=6")).length, 8);
  assert.equal(calls.filter((url) => url.includes("page=7")).length, 0);
  assert.ok(calls.some((url) => url.includes("/EMERALD/")));
  assert.ok(calls.some((url) => url.includes("/DIAMOND/")));
});

test("an open ladder page resumes without fetching apex again", async () => {
  const calls: string[] = [];
  const client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      calls.push(url);
      if (!url.includes("/entries/")) return { entries: [{ puuid: `apex-${calls.length}` }] } as T;
      const page = Number(new URL(url).searchParams.get("page"));
      if (page >= 2) return [] as T;
      return [{ puuid: `page-${calls.length}` }] as T;
    },
  };
  const first = await listEmeraldPlusCohorts(client, ["TW2"], {
    shouldContinue: () => calls.length < 4,
  });
  assert.equal(first.stopped, "time");
  assert.ok(first.openCursors.length > 0);
  const before = calls.length;
  await listEmeraldPlusCohorts(client, ["TW2"], {
    seedCohorts: first.cohorts,
    resumeCursors: first.openCursors,
  });
  const resumed = calls.slice(before);
  assert.equal(resumed.some((url) => url.includes("/challenger")), false);
  assert.ok(resumed.some((url) => url.includes("/EMERALD/")));
});

test("a short listing budget still records emerald on every server", async () => {
  const calls: string[] = [];
  let checks = 0;
  const client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      calls.push(url);
      return leagueFixture(url) as T;
    },
  };
  const listed = await listEmeraldPlusCohorts(client, ["KR", "NA1"], {
    shouldContinue: () => {
      checks += 1;
      return checks <= 10;
    },
  });
  assert.equal(listed.stopped, "time");
  assert.equal(calls.filter((url) => url.includes("page=2")).length, 0);
  for (const server of ["KR", "NA1"] as const) {
    const emerald = listed.cohorts.find((cohort) => cohort.server === server && cohort.tier === "EMERALD");
    assert.equal(emerald?.puuids.length, 1, server);
  }
});

test("repeated league pages stop once they add no new players", async () => {
  const calls: string[] = [];
  const client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      calls.push(url);
      if (url.includes("/entries/")) {
        const tier = url.includes("/EMERALD/") ? "e" : "d";
        const division = url.match(/\/(IV|III|II|I)\?/)?.[1] ?? "x";
        return [{ puuid: `${tier}-${division}` }] as T;
      }
      return { entries: [] } as T;
    },
  };
  await listEmeraldPlusCohorts(client, ["TW2"]);
  const emeraldPages = calls.filter((url) => url.includes("/EMERALD/I?"));
  assert.deepEqual(
    emeraldPages.map((url) => new URL(url).searchParams.get("page")),
    ["1", "2"],
  );
  assert.equal(calls.some((url) => url.includes("page=3")), false);
});

test("an explicit player cap stops that server before lower tiers", async () => {
  const calls: string[] = [];
  const client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      calls.push(url);
      if (url.includes("/challenger")) {
        return { entries: [{ puuid: "c1" }, { puuid: "c2" }, { puuid: "c3" }] } as T;
      }
      return { entries: [{ puuid: "other" }] } as T;
    },
  };
  const listed = await listEmeraldPlusCohorts(client, ["KR"], { maxPlayersPerServer: 2 });
  assert.equal(listed.stopped, "cap");
  assert.deepEqual(listed.cohorts.find((cohort) => cohort.tier === "CHALLENGER")?.puuids, ["c1", "c2"]);
  assert.equal(calls.some((url) => url.includes("/grandmaster")), false);
  assert.equal(calls.some((url) => url.includes("/EMERALD/")), false);
});

test("match fetches rotate through emerald before apex players are exhausted", async () => {
  const fetched: string[] = [];
  const client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      const puuid = decodeURIComponent(url.split("/by-puuid/")[1]?.split("/")[0] ?? "");
      fetched.push(puuid);
      return [] as T;
    },
  };
  let budget = 2;
  const order = planSampleOrder([
    { server: "NA1", tier: "CHALLENGER", puuids: ["c1", "c2", "c3", "c4"] },
    { server: "NA1", tier: "EMERALD", puuids: ["e1", "e2", "e3", "e4"] },
  ]);
  const stats = await fetchRecentMatches(client, order, 8, {
    shouldContinue: () => {
      if (budget <= 0) return false;
      budget -= 1;
      return true;
    },
    onMatch: () => {},
  });
  assert.deepEqual(fetched, ["c1", "e1"]);
  assert.equal(stats.stop, "time");
  assert.equal(stats.playersByTier.CHALLENGER, 1);
  assert.equal(stats.playersByTier.EMERALD, 1);
  assert.equal(stats.playersByTier.DIAMOND, 0);
});

test("a persistent rate limit stops the client without echoing the key", async () => {
  const secret = "RGAPI-test-secret-value";
  const client = createRiotClient(
    secret,
    async () => new Response("slow", { status: 429, headers: { "Retry-After": "0.001" } }),
    0,
  );
  await assert.rejects(
    () => client.getJson("https://kr.api.riotgames.com/tft/league/v1/master"),
    (error: unknown) => {
      assert.ok(error instanceof RiotRateLimitError);
      assert.equal(String(error).includes(secret), false);
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
});

test("19.1c synthwave shield nerf is Garen, the only 4-cost synthwave champion", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as {
    champions: { name: string; cost: number; traits?: string[] }[];
  };
  const synthwave = ref.champions.filter((champ) => champ.cost === 4 && champ.traits?.includes("合成波"));
  assert.deepEqual(synthwave.map((champ) => champ.name), ["蓋倫"]);
  const note = PATCH_19_1C.find((item) => item.id === "garen-synthwave");
  assert.deepEqual(note?.champions, ["蓋倫"]);
  assert.equal(note?.direction, "nerf");
});

test("version forecast follows the bulletin and does not invent win rates", () => {
  const ionic = dataset.comps.find((comp) => comp.id === "spark-jinx");
  const kayle = dataset.comps.find((comp) => comp.id === "pentakill-kayle");
  const vayne = dataset.comps.find((comp) => comp.id === "rock-vayne");
  const draven = dataset.comps.find((comp) => comp.id === "illbeats-draven");
  assert.ok(ionic && kayle && vayne && draven);
  const ionicCall = forecastComp(ionic);
  assert.equal(ionicCall.call, "up");
  assert.ok(ionicCall.reasons.some((reason) => reason.noteId === "ionic" && reason.because.includes("Ionic Spark")));
  assert.equal(forecastComp(kayle).call, "up");
  assert.equal(forecastComp(vayne).call, "down");
  assert.ok(forecastComp(vayne).reasons.some((reason) => reason.summary.includes("汎")));
  const illbeats = forecastComp(draven);
  assert.equal(illbeats.call, "down");
  assert.ok(illbeats.reasons.some((reason) => reason.noteId === "illbeats"));
  assert.ok(illbeats.reasons.some((reason) => reason.noteId === "illaoi"));

  const smeech = {
    ...ionic,
    id: "smeech",
    carry: { ...ionic.carry, id: "DA_Smeech19", name: "斯米奇" },
    signature: { ...ionic.signature, type: "trait" as const, name: "爵士樂" },
    traits: [{ ...ionic.traits[0]!, name: "爵士樂" }],
    board: [{ ...ionic.board[0]!, id: "DA_Smeech19", name: "斯米奇" }],
  };
  assert.equal(forecastComp(smeech).call, "down");

  const kdaAkali = {
    ...ionic,
    id: "kda-akali",
    carry: { ...ionic.carry, id: "DA_AkaliKDA19", name: "阿卡莉" },
    signature: { ...ionic.signature, type: "trait" as const, name: "K/DA" },
    traits: [{ ...ionic.traits[0]!, name: "K/DA" }],
    board: [{ ...ionic.board[0]!, id: "DA_AkaliKDA19", name: "阿卡莉" }],
  };
  const tdAkali = {
    ...kdaAkali,
    id: "td-akali",
    carry: { ...kdaAkali.carry, id: "DA_Akali_TrueDamage19" },
    signature: { ...kdaAkali.signature, name: "True Damage" },
    traits: [{ ...kdaAkali.traits[0]!, name: "True Damage" }],
    board: [{ ...kdaAkali.board[0]!, id: "DA_Akali_TrueDamage19" }],
  };
  assert.equal(forecastComp(kdaAkali).reasons.some((reason) => reason.noteId === "akali-td"), false);
  assert.equal(forecastComp(tdAkali).call, "up");
  assert.ok(forecastComp(tdAkali).reasons.some((reason) => reason.noteId === "akali-td"));

  const quiet = {
    ...ionic,
    id: "quiet",
    carry: { ...ionic.carry, id: "DA_Lulu19", name: "露璐" },
    signature: { ...ionic.signature, type: "trait" as const, name: "超流行" },
    traits: [{ ...ionic.traits[0]!, name: "超流行" }],
    board: [{ ...ionic.board[0]!, id: "DA_Lulu19", name: "露璐", items: [] }],
    carryItems: [],
    itemSets: [],
    augments: { pattern: "未分類", entries: [] },
  };
  const quietCall = forecastComp(quiet);
  assert.equal(quietCall.call, "unchanged");
  assert.equal(JSON.stringify(quietCall).includes("winRate"), false);
  assert.equal(JSON.stringify(quietCall).includes("前四"), false);
});

test("19.1c attributes Yone final strike / Heartsteel bias and Renekton hero augment accurately", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as {
    champions: { name: string }[];
    augments: { id: string; name: string }[];
  };
  assert.ok(ref.champions.some((champ) => champ.name === "犽凝"));
  assert.ok(ref.augments.some((aug) => aug.id === "DA_Renekton19_HeroAugment" && aug.name === "救生員值勤中"));

  const wukong = PATCH_19_1C.find((item) => item.id === "wukong");
  assert.ok(wukong);
  assert.equal(wukong.summary.includes("235/350"), false);

  const yoneNote = PATCH_19_1C.find((item) => item.id === "yone");
  assert.deepEqual(yoneNote?.champions, ["犽凝"]);
  assert.equal(yoneNote?.direction, "buff");

  const renektonNote = PATCH_19_1C.find((item) => item.id === "renekton-lifeguard");
  assert.deepEqual(renektonNote?.augments, ["救生員值勤中"]);
  assert.equal(renektonNote?.direction, "nerf");

  const base = dataset.comps.find((comp) => comp.id === "spark-jinx")!;
  const yoneComp = {
    ...base,
    id: "heartsteel-yone",
    carry: { ...base.carry, id: "DA_Yone19", name: "犽凝" },
    signature: { ...base.signature, type: "trait" as const, name: "心鋼之聲" },
    traits: [{ ...base.traits[0]!, name: "心鋼之聲" }],
    board: [{ ...base.board[0]!, id: "DA_Yone19", name: "犽凝", items: [] }],
    carryItems: [],
    itemSets: [],
    augments: { pattern: "未分類", entries: [] },
  };
  const yoneForecast = forecastComp(yoneComp);
  assert.equal(yoneForecast.call, "up");
  assert.ok(yoneForecast.reasons.some((reason) => reason.noteId === "yone" && reason.because.includes("犽凝")));

  const renektonComp = {
    ...yoneComp,
    id: "renekton-hero",
    carry: { ...base.carry, id: "DA_Renekton19", name: "雷尼克頓" },
    signature: { ...base.signature, type: "trait" as const, name: "海灘流行" },
    traits: [{ ...base.traits[0]!, name: "海灘流行" }],
    board: [{ ...base.board[0]!, id: "DA_Renekton19", name: "雷尼克頓", items: [] }],
    augments: {
      pattern: "英雄強化",
      entries: [{ name: "救生員值勤中", category: "戰力" as const, rate: 0.5, icon: null }],
    },
  };
  const renektonForecast = forecastComp(renektonComp);
  assert.equal(renektonForecast.call, "down");
  assert.ok(
    renektonForecast.reasons.some((reason) => reason.noteId === "renekton-lifeguard" && reason.because.includes("救生員值勤中")),
  );
});

test("fetchRecentMatches does not skip unfinished players or mark failed matches as seen", async () => {
  const order = [
    { server: "NA1" as const, tier: "EMERALD" as const, puuid: "p1" },
    { server: "NA1" as const, tier: "EMERALD" as const, puuid: "p2" },
  ];

  // Case A: time budget runs out mid-player after match m1, before m2
  let matchCalls = 0;
  const seenMatches: string[] = [];
  const timeClient: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      if (url.includes("/ids?")) return ["m1", "m2"] as T;
      matchCalls += 1;
      return { info: { game_datetime: matchCalls } } as T;
    },
  };
  let checks = 0;
  const partialTime = await fetchRecentMatches(timeClient, order, 8, {
    shouldContinue: () => {
      checks += 1;
      // 1: before p1, 2: before m1, 3: before m2 -> stop!
      return checks <= 2;
    },
    onMatch: (_p, m) => seenMatches.push(String(m.info?.game_datetime)),
  });
  assert.equal(partialTime.stop, "time");
  assert.equal(partialTime.playersFetched, 0);
  assert.deepEqual(partialTime.seenMatchIds.NA1, ["m1"]);

  // Resume from order.slice(partialTime.playersFetched) with partialTime.seenMatchIds
  const resumedUrls: string[] = [];
  const resumeClient: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      resumedUrls.push(url);
      if (url.includes("/by-puuid/p1/ids")) return ["m1", "m2"] as T;
      if (url.includes("/by-puuid/p2/ids")) return ["m3"] as T;
      return { info: {} } as T;
    },
  };
  const resumed = await fetchRecentMatches(
    resumeClient,
    order.slice(partialTime.playersFetched),
    8,
    { shouldContinue: () => true, onMatch: () => {} },
    partialTime.seenMatchIds,
  );
  assert.equal(resumed.stop, "complete");
  assert.equal(resumed.playersFetched, 2);
  assert.equal(resumedUrls.some((u) => u.endsWith("/matches/m1")), false);
  assert.equal(resumedUrls.some((u) => u.endsWith("/matches/m2")), true);
  assert.equal(resumedUrls.some((u) => u.endsWith("/matches/m3")), true);

  // Case B: match m2 fails with rate limit -> m1 stays seen, m2 is NOT marked seen, player is NOT marked fetched
  const rateClient: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      if (url.includes("/ids?")) return ["m1", "m2"] as T;
      if (url.endsWith("/matches/m2")) throw new RiotRateLimitError();
      return { info: {} } as T;
    },
  };
  const partialRate = await fetchRecentMatches(rateClient, order, 8, {
    shouldContinue: () => true,
    onMatch: () => {},
  });
  assert.equal(partialRate.stop, "rate");
  assert.equal(partialRate.playersFetched, 0);
  assert.deepEqual(partialRate.seenMatchIds.NA1, ["m1"]);
});

test("sample dataset keeps DIAMOND+ rankFilter and TW2/KR/NA1 servers", () => {
  const sample = buildSampleDataset();
  assert.equal(sample.meta.isSample, true);
  assert.equal(sample.meta.rankFilter, "DIAMOND+");
  assert.deepEqual(sample.meta.servers, ["TW2", "KR", "NA1"]);
});

test("buildView hides ultra-weak comps from ranked list while exposing weakHidden for direct links", () => {
  const sample = buildSampleDataset();
  const weakComp = {
    ...sample.comps[0]!,
    id: "ultra-weak-test",
    name: "弱勢測試陣",
    servers: {
      TW2: { games: 40, wins: 0, top4: 10, placementSum: 240, uniquePlayers: 30 },
      KR: { games: 0, wins: 0, top4: 0, placementSum: 0, uniquePlayers: 0 },
      NA1: { games: 40, wins: 1, top4: 12, placementSum: 232, uniquePlayers: 30 },
    },
  };
  const next = buildView({ ...sample, comps: [...sample.comps, weakComp] }, "all");
  assert.equal(next.ranked.some((c) => c.comp.id === "ultra-weak-test"), false);
  assert.equal(next.steal.some((c) => c.comp.id === "ultra-weak-test"), false);
  const hidden = next.weakHidden.find((c) => c.comp.id === "ultra-weak-test");
  assert.ok(hidden);
  assert.equal(hidden.weakHidden, true);
});

test("forecastComp matches raw DA_* item codes identically to localized item names", () => {
  const sample = buildSampleDataset();
  const base = {
    ...sample.comps[0]!,
    carry: { id: "DA_Test19", name: "測試英雄", icon: null },
    signature: { ...sample.comps[0]!.signature, name: "測試羈絆" },
    traits: [],
    board: [],
    itemSets: [],
    augments: { pattern: "未分類", entries: [] },
    carryItems: [{ name: "DA_Artifact_GoldCollector", rate: 0.4 }],
  };
  const res = forecastComp(base, PATCH_19_1C);
  assert.equal(res.call, "down");
  assert.ok(res.reasons.some((r) => r.noteId === "collector"));
});

test("ranged mages Neeko and Vladimir default to back row, transition items localize, and role item loadouts derive 主C/主坦/副C", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as Parameters<typeof recommendCompsByOpener>[2];
  const map = itemLabelMap(ref.items);
  const placed = layoutBoard(
    [
      { id: "DA_Neeko19", name: "妮可" },
      { id: "DA_Vladimir19", name: "弗拉迪米爾" },
      { id: "DA_Galio19", name: "加里歐" },
    ],
    "DA_Neeko19",
  );
  assert.equal(placed.find((u) => u.name === "妮可")?.row, 3);
  assert.equal(placed.find((u) => u.name === "弗拉迪米爾")?.row, 3);
  assert.equal(placed.find((u) => u.name === "加里歐")?.row, 0);

  const sample = buildSampleDataset();
  const withRawTrans = {
    ...sample.comps[0]!,
    itemSets: [],
    board: [
      { id: "DA_Smeech19", name: "斯米奇", cost: 5, stars: 2, items: ["DA_SteraksGage", "DA_Bloodthirster"], icon: null, row: 1, col: 5 },
      { id: "DA_Galio19", name: "加里歐", cost: 4, stars: 2, items: ["DA_GargoyleStoneplate", "DA_WarmogsArmor"], icon: null, row: 0, col: 3 },
      { id: "DA_Mel19", name: "梅爾", cost: 5, stars: 2, items: ["DA_SpearOfShojin", "DA_JeweledGauntlet"], icon: null, row: 3, col: 0 },
    ],
    carry: { id: "DA_Smeech19", name: "斯米奇", icon: null },
    transitions: [
      {
        stage: "前期" as const,
        level: "4等",
        note: "測試",
        units: [{ id: "DA_Galio19", name: "加里歐", cost: 4, stars: 2, items: ["DA_WarmogsArmor"], icon: null, row: 0, col: 3 }],
      },
    ],
  };
  const merged = mergeDisplayedComp(withRawTrans, [], map);
  assert.equal(merged.transitions[0]?.units[0]?.items[0], "好戰者鎧甲");

  const roles = deriveRoleItemRecommendations(merged, map);
  assert.deepEqual(roles.map((r) => r.role), ["主C", "主坦", "副C"]);
  assert.equal(roles[0]?.unitName, "斯米奇");
  assert.equal(roles[1]?.unitName, "加里歐");
  assert.equal(roles[2]?.unitName, "梅爾");
  assert.ok(roles[0]?.items.every((it) => Boolean(it.icon)));
});

test("parseTierQuotas and listStratifiedCohorts sample across Diamond+ tiers with shortfall backfill and full knownPuuids", async () => {
  assert.deepEqual(parseTierQuotas("CHALLENGER:25,GRANDMASTER:25,MASTER:25,DIAMOND:25"), {
    CHALLENGER: 25,
    GRANDMASTER: 25,
    MASTER: 25,
    DIAMOND: 25,
  });
  assert.equal(parseTierQuotas(""), undefined);

  const client: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      if (url.includes("/challenger")) {
        return { entries: [{ puuid: "c1", leaguePoints: 900 }] } as T; // shortfall of 1
      }
      if (url.includes("/grandmaster")) {
        return {
          entries: [
            { puuid: "g1", leaguePoints: 600 },
            { puuid: "g2", leaguePoints: 700 },
            { puuid: "g3", leaguePoints: 500 },
          ],
        } as T;
      }
      if (url.includes("/master")) {
        return { entries: [{ puuid: "m1" }, { puuid: "m2" }, { puuid: "m3" }] } as T;
      }
      if (url.includes("/DIAMOND/I")) {
        return [{ puuid: "d1" }, { puuid: "d2" }, { puuid: "d3" }, { puuid: "d4" }] as T;
      }
      return [] as T;
    },
  };

  const res = await listStratifiedCohorts(client, ["TW2"], {
    CHALLENGER: 2,
    GRANDMASTER: 2,
    MASTER: 2,
    DIAMOND: 2,
  });
  assert.equal(res.stopped, "complete");
  assert.equal(res.requests, 4);
  const byTier = Object.fromEntries(res.cohorts.map((c) => [c.tier, c.puuids]));
  assert.deepEqual(byTier.CHALLENGER, ["c1"]);
  // Grandmaster sorted by LP desc + backfilled the 1 shortfall from Challenger
  assert.deepEqual(byTier.GRANDMASTER, ["g2", "g1", "g3"]);
  assert.deepEqual(byTier.MASTER, ["m1", "m2"]);
  assert.deepEqual(byTier.DIAMOND, ["d1", "d2"]);
  const totalPicked = res.cohorts.reduce((sum, c) => sum + c.puuids.length, 0);
  assert.equal(totalPicked, 8);
  // All fetched Diamond+ players (including non-sampled d3, d4, m3) stay in knownPuuidsByServer
  assert.equal(res.knownPuuidsByServer.TW2.length, 11);
  assert.ok(res.knownPuuidsByServer.TW2.includes("d4"));
});

test("mergeSameSignatureComps merges high-overlap secondary carries into most-played carry within the same signature", () => {
  const base = dataset.comps[0]!;
  const makeUnit = (id: string, name: string) => ({
    ...base.board[0]!,
    id,
    name,
    items: [] as string[],
  });
  const sharedBoard = [
    makeUnit("DA_19_Ahri", "阿璃"),
    makeUnit("DA_Alune19", "亞盧妮"),
    makeUnit("DA_Malzahar19", "馬爾札哈"),
    makeUnit("DA_Leona19", "雷歐娜"),
    makeUnit("DA_Garen19", "蓋倫"),
    makeUnit("DA_KSante19", "卡桑帝"),
    makeUnit("DA_DrMundo19", "蒙多醫生"),
    makeUnit("DA_Rakan19", "銳空"),
  ];
  const nidaleeBoard = [
    ...sharedBoard.slice(0, 6),
    makeUnit("DA_Nidalee19", "奈德麗"),
    makeUnit("DA_Yone19", "犽凝"),
  ];
  const luluBoard = [
    makeUnit("DA_Lulu19", "露璐"),
    makeUnit("DA_Ziggs19", "希格斯"),
    makeUnit("DA_Kennen19", "凱能"),
    makeUnit("DA_Poppy19", "波比"),
    makeUnit("DA_Bard19", "巴德"),
    makeUnit("DA_Veigar19", "維迦"),
    makeUnit("DA_Kobuko19", "柯布柯"),
    makeUnit("DA_Gnar19", "吶兒"),
  ];
  const stats = (twGames: number, twTop4: number, twWins: number, naGames: number, naTop4: number, naWins: number) => ({
    TW2: { games: twGames, wins: twWins, top4: twTop4, placementSum: twGames * 4, uniquePlayers: twGames },
    KR: { games: 0, wins: 0, top4: 0, placementSum: 0, uniquePlayers: 0 },
    NA1: { games: naGames, wins: naWins, top4: naTop4, placementSum: naGames * 4, uniquePlayers: naGames },
  });

  const ahri = {
    ...base,
    id: "choreo-ahri",
    name: "編舞者・阿璃",
    carry: { id: "DA_19_Ahri", name: "阿璃", icon: "champions/DA_19_Ahri.png" },
    signature: { ...base.signature, type: "trait" as const, id: "DA_Choreographer19", name: "編舞者" },
    servers: stats(72, 40, 10, 100, 55, 14),
    board: sharedBoard,
  };
  const nidalee = {
    ...ahri,
    id: "choreo-nidalee",
    name: "編舞者・奈德麗",
    carry: { id: "DA_Nidalee19", name: "奈德麗", icon: "champions/DA_Nidalee19.png" },
    servers: stats(19, 16, 8, 20, 17, 9),
    board: nidaleeBoard,
  };
  const lulu = {
    ...ahri,
    id: "choreo-lulu",
    name: "編舞者・露璐",
    carry: { id: "DA_Lulu19", name: "露璐", icon: "champions/DA_Lulu19.png" },
    servers: stats(10, 5, 1, 10, 5, 1),
    board: luluBoard,
  };
  const kdaAhri = {
    ...ahri,
    id: "kda-ahri",
    name: "K/DA・阿璃",
    signature: { ...base.signature, type: "trait" as const, id: "DA_KDA19", name: "K/DA" },
    servers: stats(35, 15, 3, 40, 18, 4),
    board: sharedBoard,
  };

  const merged = mergeSameSignatureComps({
    meta: dataset.meta,
    comps: [nidalee, ahri, lulu, kdaAhri],
  });

  assert.equal(merged.dataset.comps.length, 3);
  assert.equal(merged.aliases.get("choreo-nidalee"), "choreo-ahri");
  const mergedAhri = merged.dataset.comps.find((c) => c.id === "choreo-ahri")!;
  assert.equal(mergedAhri.carry.name, "阿璃");
  assert.equal(mergedAhri.servers.TW2.games, 91);
  assert.equal(mergedAhri.servers.NA1.games, 120);
  assert.equal(mergedAhri.mergedVariants?.length, 1);
  assert.equal(mergedAhri.mergedVariants?.[0]?.carryName, "奈德麗");
  assert.equal(mergedAhri.mergedVariants?.[0]?.games, 39);
  // Searching the absorbed carry name still finds the merged comp
  assert.equal(compMatches(mergedAhri, "奈德麗"), true);
  // Low-overlap same-signature comp and different-signature comp stay separate
  assert.ok(merged.dataset.comps.some((c) => c.id === "choreo-lulu"));
  assert.ok(merged.dataset.comps.some((c) => c.id === "kda-ahri"));
});

test("champion route parses and formats cleanly", () => {
  assert.equal(formatHash({ name: "champion", id: "DA_19_Ahri" }), "#/champion/DA_19_Ahri");
  assert.deepEqual(parseHash("#/champion/DA_19_Ahri"), { name: "champion", id: "DA_19_Ahri" });
  assert.deepEqual(parseHash("#/champion/%E9%98%BF%E7%92%83"), { name: "champion", id: "阿璃" });
});

test("champion-details.json covers all 94 Set 19 champions with clean zh_TW abilities and 1/2/3-star stats", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as {
    champions: { id: string; name: string }[];
  };
  const details = JSON.parse(readFileSync("public/data/champion-details.json", "utf8")) as {
    champions: Record<
      string,
      {
        id: string;
        name: string;
        role: string;
        splashUrl: string;
        stats: { hp: number[]; ad: number[]; mana: number[]; range: number };
        ability: { name: string; desc: string };
      }
    >;
  };
  assert.equal(Object.keys(details.champions).length, ref.champions.length);
  let withHp = 0;
  for (const champ of ref.champions) {
    const entry = details.champions[champ.id];
    assert.ok(entry, `Missing champion-details entry for ${champ.id}`);
    assert.equal(entry.name, champ.name);
    assert.ok(entry.ability.name.length > 0, `Empty ability name for ${champ.id}`);
    assert.ok(entry.ability.desc.length > 0, `Empty ability desc for ${champ.id}`);
    assert.equal(entry.ability.desc.includes("<TFT"), false, `Unresolved XML tag in ${champ.id}`);
    if (entry.stats.hp !== null) {
      assert.equal(entry.stats.hp.length, 3, champ.id);
      assert.ok(entry.stats.hp[0]! > 0 && entry.stats.hp[2]! > entry.stats.hp[0]!, champ.id);
      withHp++;
    }
    assert.equal(entry.stats.ad.length, 3, champ.id);
    assert.equal(entry.stats.mana.length, 2, champ.id);
  }
  assert.ok(withHp >= 90, `Expected at least 90 champions with base HP, got ${withHp}`);
});

test("reference.json items have clean zh_TW stat names without bare/unnamed stat lines", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as ReferenceData;
  const bareRe = /^(?:[+-]\d+(?:\.\d+)?%?(?:\s+|$))+/;
  for (const item of ref.items) {
    const firstLine = (item.effect ?? "").split("\n")[0]?.trim() ?? "";
    assert.equal(
      (item.effect ?? "").includes("圖示未在文字中標名"),
      false,
      `Unnamed stat marker remains on ${item.id}`,
    );
    assert.equal(bareRe.test(firstLine), false, `Bare stat line remains on ${item.id}: ${firstLine}`);
  }
  const byId = new Map(ref.items.map((item) => [item.id, item]));
  assert.deepEqual(byId.get("DA_Component_BFSword")?.stats, ["物攻 +10%"]);
  assert.deepEqual(byId.get("DA_SpearOfShojin")?.stats, ["物攻 +18%", "魔攻 +18%", "魔力回復 +1"]);
  assert.deepEqual(byId.get("DA_TitansResolve")?.stats, ["物防 +20", "攻速 +10%"]);
});

test("recommendCompsByOpener respects custom limit for full tier-list sync filtering", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as ReferenceData;
  const sample = buildSampleDataset();
  const top4 = recommendCompsByOpener(sample.comps, ["暴風之劍", "女神之淚"], ref);
  const all = recommendCompsByOpener(sample.comps, ["暴風之劍", "女神之淚"], ref, Number.POSITIVE_INFINITY);
  assert.ok(top4.length <= 4);
  assert.ok(all.length >= top4.length);
  if (all.length > 4) {
    assert.equal(top4.length, 4);
  }
});

test("dataCache deduplicates concurrent fetches, serves peek synchronously, and retries after error", async () => {
  resetDataCache();
  assert.equal(peekReference(), null);

  let calls = 0;
  const failingFetch = (async () => {
    calls += 1;
    return { ok: false, status: 503, json: async () => ({}) };
  }) as unknown as typeof fetch;

  await assert.rejects(() => loadReference("/", failingFetch), /HTTP 503/);
  assert.equal(calls, 1);
  assert.equal(peekReference(), null);

  const payload = {
    source: { patch: "16.23.1", locale: "zh_TW", champions: "", traits: "", items: "", augments: "" },
    champions: [],
    items: [],
    traits: [],
    augments: [],
    augmentRewards: { available: false, note: "", columns: [], rows: [] },
    trueDamageRewards: { available: false, note: "", columns: [], rows: [], traitId: "t" },
  };
  const okFetch = (async () => {
    calls += 1;
    return { ok: true, status: 200, json: async () => payload };
  }) as unknown as typeof fetch;

  const [a, b] = await Promise.all([loadReference("/", okFetch), loadReference("/", okFetch)]);
  assert.equal(calls, 2);
  assert.equal(a, b);
  assert.equal(peekReference(), a);

  // Subsequent load returns cached reference without issuing another fetch
  const c = await loadReference("/", okFetch);
  assert.equal(calls, 2);
  assert.equal(c, a);
  resetDataCache();
});

test("favorites storage toggles, deduplicates, and round-trips cleanly", () => {
  const mem = new Map<string, string>();
  const mockStore = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
  assert.deepEqual(readFavoriteIds(mockStore), []);
  let ids = toggleFavoriteId([], "comp-a");
  ids = toggleFavoriteId(ids, "comp-b");
  assert.deepEqual(ids, ["comp-b", "comp-a"]);
  writeFavoriteIds(ids, mockStore);
  assert.deepEqual(readFavoriteIds(mockStore), ["comp-b", "comp-a"]);
  ids = toggleFavoriteId(ids, "comp-a");
  assert.deepEqual(ids, ["comp-b"]);
});

test("compareViewComps computes shared/unique units, overlap ratio, and shared carry items", () => {
  const sample = buildSampleDataset();
  const view = buildView(sample, "all");
  assert.ok(view.ranked.length >= 2);
  const a = view.ranked[0]!;
  const b = view.ranked[1]!;
  const cmp = compareViewComps(a, b);
  assert.ok(cmp.overlapRatio >= 0 && cmp.overlapRatio <= 1);
  assert.equal(
    cmp.sharedUnits.length + cmp.onlyAUnits.length,
    new Set(a.comp.board.map((u) => u.id)).size,
  );
  assert.equal(
    cmp.sharedUnits.length + cmp.onlyBUnits.length,
    new Set(b.comp.board.map((u) => u.id)).size,
  );
  // Self comparison yields 100% overlap and zero unique units
  const selfCmp = compareViewComps(a, a);
  assert.equal(selfCmp.overlapRatio, 1);
  assert.equal(selfCmp.onlyAUnits.length, 0);
  assert.equal(selfCmp.onlyBUnits.length, 0);
});

test("parseHash and formatHash round-trip artifacts route and query parameters", () => {
  assert.deepEqual(parseHash("#/artifacts"), {
    name: "artifacts",
    mode: "artifact",
    artifactId: "",
    championId: "",
    compId: "",
  });
  assert.equal(formatHash({ name: "artifacts", mode: "artifact" }), "#/artifacts");

  const detailed = {
    name: "artifacts" as const,
    mode: "champion" as const,
    artifactId: "DA_Artifact_GamblersBlade",
    championId: "DA_Kaisa19",
    compId: "spark-jinx",
  };
  const hash = formatHash(detailed);
  assert.equal(hash, "#/artifacts?m=champion&a=DA_Artifact_GamblersBlade&c=DA_Kaisa19&comp=spark-jinx");
  assert.deepEqual(parseHash(hash), detailed);
});

test("artifact-guides.json covers all 32 Set 19 artifacts with valid champion and item references", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as ReferenceData;
  const guides = JSON.parse(readFileSync("public/data/artifact-guides.json", "utf8")) as ArtifactGuidesDoc;
  const refArtifacts = ref.items.filter((item) => item.category === "奧恩神器與特殊裝備");
  assert.equal(refArtifacts.length, 32);
  assert.equal(guides.artifacts.length, 32);

  const refArtifactIds = new Set(refArtifacts.map((item) => item.id));
  const champIds = new Set(ref.champions.map((c) => c.id));
  const itemNames = new Set(ref.items.map((i) => i.name));
  const seen = new Set<string>();

  for (const art of guides.artifacts) {
    assert.ok(refArtifactIds.has(art.id), `Unknown artifact id: ${art.id}`);
    assert.equal(seen.has(art.id), false, `Duplicate artifact id: ${art.id}`);
    seen.add(art.id);
    assert.ok(art.holders.length >= 3, `${art.id} should have at least 3 holders`);
    for (const holder of art.holders) {
      assert.ok(champIds.has(holder.championId), `Unknown championId ${holder.championId} in ${art.id}`);
      for (const pairItem of holder.pairItems) {
        assert.ok(itemNames.has(pairItem), `Unknown pairItem ${pairItem} in ${art.id}/${holder.championId}`);
      }
    }
  }
});

test("buildArtifactCatalog, buildHeroArtifactIndex, filterHoldersByComp, and alias search work cleanly", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as ReferenceData;
  const guides = JSON.parse(readFileSync("public/data/artifact-guides.json", "utf8")) as ArtifactGuidesDoc;
  const sample = buildSampleDataset();
  const mockStats: ArtifactStatsDoc = {
    patch: "19.2b",
    generatedAt: "2026-12-22T00:00:00.000Z",
    totalBoards: 100,
    seenMatchIds: [],
    unitBaselines: {
      DA_Kaisa19: { games: 40, placementSum: 162 },
    },
    artifacts: {
      DA_Artifact_GamblersBlade: {
        games: 25,
        placementSum: 97.5,
        avgPlacement: 3.9,
        delta: -0.6,
        holders: {
          DA_Kaisa19: {
            games: MIN_ARTIFACT_SAMPLE + 2,
            placementSum: (MIN_ARTIFACT_SAMPLE + 2) * 3.6,
            avgPlacement: 3.6,
            delta: -0.45,
            pairCounts: { "鬼索的狂暴之刃": 9, "紅霸符": 7 },
            topPairItems: ["鬼索的狂暴之刃", "紅霸符"],
          },
        },
      },
    },
  };

  const catalog = buildArtifactCatalog(guides, mockStats, ref, {});
  assert.equal(catalog.length, 32);
  const gamblers = catalog.find((a) => a.id === "DA_Artifact_GamblersBlade");
  assert.ok(gamblers);
  assert.equal(gamblers.games, 25);
  assert.equal(gamblers.hasLiveStats, true);

  const kaisaHolder = gamblers.holders.find((h) => h.championId === "DA_Kaisa19");
  assert.ok(kaisaHolder);
  assert.equal(kaisaHolder.hasLiveStats, true);
  assert.equal(kaisaHolder.delta, -0.45);

  // Alias search finds Zhonyas by colloquial name "金身"
  const zhonyas = catalog.find((a) => a.id === "DA_Artifact_ZhonyasParadox");
  assert.ok(zhonyas);
  assert.equal(matchesArtifactSearch(zhonyas, "金身"), true);
  assert.equal(matchesArtifactSearch(zhonyas, "賭徒"), false);

  // Reverse index maps champions back to their recommended artifacts
  const heroIndex = buildHeroArtifactIndex(catalog, ref, {});
  const kaisaEntry = heroIndex.find((h) => h.champion.id === "DA_Kaisa19");
  assert.ok(kaisaEntry && kaisaEntry.matches.length > 0);
  assert.ok(kaisaEntry.matches.some((m) => m.artifactId === "DA_Artifact_GamblersBlade"));

  // Comp filter narrows holders to units on the selected comp's board
  const baseComp = sample.comps[0]!;
  const kaisaOnlyComp = {
    ...baseComp,
    carry: { ...baseComp.carry, id: "DA_Kaisa19", name: "凱莎" },
    board: [{ ...baseComp.board[0]!, id: "DA_Kaisa19", name: "凱莎" }],
  };
  const filtered = filterHoldersByComp(gamblers.holders, kaisaOnlyComp);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]!.championId, "DA_Kaisa19");
});

test("artifact-aggregator deduplicates match IDs and computes champion-baseline delta and topPairItems", () => {
  const ref = JSON.parse(readFileSync("public/data/reference.json", "utf8")) as ReferenceData;
  const acc = createArtifactAccumulator(null, "19.2b", ["DA_Artifact_GamblersBlade"]);
  const labels = itemLabelMap(ref.items);
  const catalog = {
    setId: "19",
    units: {
      DA_Kaisa19: { id: "DA_Kaisa19", name: "凱莎", cost: 4, traits: [], icon: null },
    },
    traits: {},
    augments: {},
    exclusiveAugments: {},
  };

  // Match 1: DA_Kaisa19 finishes 2nd WITH GamblersBlade + Rageblade, and another player has DA_Kaisa19 finishing 6th WITHOUT it
  const match1 = {
    metadata: { match_id: "TW2_1001" },
    info: {
      participants: [
        {
          placement: 2,
          units: [
            {
              character_id: "DA_Kaisa19",
              itemNames: ["DA_Artifact_GamblersBlade", "TFT_Item_GuinsoosRageblade"],
            },
          ],
        },
        {
          placement: 6,
          units: [{ character_id: "DA_Kaisa19", itemNames: ["TFT_Item_GuinsoosRageblade"] }],
        },
      ],
    },
  };

  recordMatchArtifacts(acc, match1, catalog, labels);
  // Duplicate match ID should be ignored
  recordMatchArtifacts(acc, match1, catalog, labels);

  // Non-ranked queue matches (e.g. Hyper Roll / Normal) should be ignored even when they contain artifacts
  recordMatchArtifacts(
    acc,
    {
      metadata: { match_id: "TW2_NORMAL_1" },
      info: {
        queue_id: 1090,
        participants: [
          {
            placement: 1,
            units: [{ character_id: "DA_Kaisa19", itemNames: ["DA_Artifact_GamblersBlade"] }],
          },
        ],
      },
    },
    catalog,
    labels,
  );

  const stats = finalizeArtifactStats(acc);
  assert.equal(stats.totalBoards, 2);
  const art = stats.artifacts.DA_Artifact_GamblersBlade;
  assert.ok(art);
  assert.equal(art.games, 1);
  assert.equal(art.avgPlacement, 2);
  const kaisa = art.holders.DA_Kaisa19;
  assert.ok(kaisa);
  assert.equal(kaisa.games, 1);
  assert.equal(kaisa.avgPlacement, 2);
  // Baseline across both Kaisa boards is (2 + 6) / 2 = 4.0 -> delta = 2.0 - 4.0 = -2.0
  assert.equal(kaisa.delta, -2);
  assert.deepEqual(kaisa.topPairItems, ["鬼索的狂暴之刃"]);
});

test("clusterBoard promotes Malzahar over Baron Nashor and avoids 1-unit unique trait splits", () => {
  const baronResult = clusterBoard({
    units: [
      {
        id: "DA_BaronNashor19",
        cost: 7,
        stars: 2,
        itemCount: 3,
        carryScore: 9,
        traitIds: ["DA_BaronNashor19_UniqueTrait"],
      },
      {
        id: "DA_Malzahar19",
        cost: 3,
        stars: 3,
        itemCount: 3,
        carryScore: 8,
        traitIds: ["DA_Prodigy19", "DA_Malzahar19_UniqueTrait"],
      },
    ],
    traitsActive: [
      { id: "DA_BaronNashor19_UniqueTrait", kind: "class", unique: true, tier: 1, unitCount: 1 },
      { id: "DA_Malzahar19_UniqueTrait", kind: "class", unique: true, tier: 1, unitCount: 1 },
      { id: "DA_Prodigy19", kind: "band", unique: false, tier: 2, unitCount: 5 },
    ],
    augments: [],
  });
  assert.equal(baronResult.carryId, "DA_Malzahar19");
  assert.equal(baronResult.signature.id, "DA_Prodigy19");

  const rakanResult = clusterBoard({
    units: [
      {
        id: "DA_Rakan19",
        cost: 7,
        stars: 2,
        itemCount: 3,
        carryScore: 9,
        traitIds: ["DA_Rakan19_UniqueTrait", "DA_Choreographer19"],
      },
    ],
    traitsActive: [
      { id: "DA_Rakan19_UniqueTrait", kind: "band", unique: true, tier: 1, unitCount: 1 },
      { id: "DA_Choreographer19", kind: "class", unique: false, tier: 2, unitCount: 4 },
    ],
    augments: [],
  });
  assert.equal(rakanResult.signature.id, "DA_Choreographer19");
});

test("mergeSameSignatureComps absorbs unique-trait Baron/Rakan/Sona/Smeech splits into canonical comps", () => {
  const base = dataset.comps[0]!;
  const stats = (games: number) => ({
    TW2: { games: Math.floor(games / 2), wins: 5, top4: Math.floor(games / 4), placementSum: games * 2, uniquePlayers: Math.floor(games / 2) },
    KR: { games: 0, wins: 0, top4: 0, placementSum: 0, uniquePlayers: 0 },
    NA1: { games: games - Math.floor(games / 2), wins: 5, top4: Math.floor(games / 4), placementSum: games * 2, uniquePlayers: games - Math.floor(games / 2) },
  });

  const malz = {
    ...base,
    id: "da-malzahar19-trait-da-prodigy19",
    name: "不世之才・馬爾札哈",
    clusterKey: "DA_Malzahar19|trait:DA_Prodigy19",
    carry: { id: "DA_Malzahar19", name: "馬爾札哈", icon: "champions/DA_Malzahar19.png" },
    signature: { ...base.signature, type: "trait" as const, id: "DA_Prodigy19", name: "不世之才" },
    servers: stats(100),
  };
  const baron = {
    ...base,
    id: "da-baronnashor19-trait-da-baronnashor19-uniquetrait",
    name: "一怪樂團・巴龍納什",
    clusterKey: "DA_BaronNashor19|trait:DA_BaronNashor19_UniqueTrait",
    carry: { id: "DA_BaronNashor19", name: "巴龍納什", icon: "champions/DA_BaronNashor19.png" },
    signature: { ...base.signature, type: "trait" as const, id: "DA_BaronNashor19_UniqueTrait", name: "一怪樂團" },
    servers: stats(40),
  };
  const sonaCollab = {
    ...base,
    id: "da-sona19-trait-da-collab19",
    name: "合作・索娜",
    clusterKey: "DA_Sona19|trait:DA_Collab19",
    carry: { id: "DA_Sona19", name: "索娜", icon: "champions/DA_Sona19.png" },
    signature: { ...base.signature, type: "trait" as const, id: "DA_Collab19", name: "合作" },
    servers: stats(50),
  };
  const sonaProducer = {
    ...sonaCollab,
    id: "da-sona19-trait-da-sona19-uniquetrait",
    name: "製作人・索娜",
    clusterKey: "DA_Sona19|trait:DA_Sona19_UniqueTrait",
    signature: { ...base.signature, type: "trait" as const, id: "DA_Sona19_UniqueTrait", name: "製作人" },
    servers: stats(30),
  };

  const merged = mergeSameSignatureComps({
    meta: dataset.meta,
    comps: [malz, baron, sonaCollab, sonaProducer],
  });

  assert.equal(merged.dataset.comps.length, 2);
  assert.equal(merged.aliases.get(baron.id), malz.id);
  assert.equal(merged.aliases.get(sonaProducer.id), sonaCollab.id);
  const outMalz = merged.dataset.comps.find((c) => c.id === malz.id)!;
  assert.equal(outMalz.servers.TW2.games + outMalz.servers.NA1.games, 140);
  assert.equal(outMalz.mergedVariants?.[0]?.carryName, "巴龍納什");
});

test("compTempo labels Lv10 Sona and Lv9 Smeech boards accurately", () => {
  const base = dataset.comps[0]!;
  const lv9Comp = {
    ...base,
    carry: { id: "DA_Jhin19", name: "燼", icon: null },
    board: Array.from({ length: 9 }, (_, i) => ({
      ...base.board[0]!,
      id: i === 8 ? "DA_Smeech19" : `DA_U${i}`,
      name: i === 8 ? "斯米奇" : `U${i}`,
      cost: 4,
      stars: 2,
    })),
  };
  assert.equal(compTempo(lv9Comp).label, "營運九五");

  const lv10Comp = {
    ...lv9Comp,
    board: [
      ...lv9Comp.board,
      { ...base.board[0]!, id: "DA_Sona19", name: "索娜", cost: 7, stars: 2 },
    ],
  };
  assert.equal(compTempo(lv10Comp).label, "營運上 10");
});
