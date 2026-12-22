import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compTrend } from "../src/domain/guide";
import {
  findCuratedGuide,
  itemLabelMap,
  layoutBoard,
  localizeItem,
  normItemCode,
  type CuratedGuide,
  type ItemLabel,
} from "../src/domain/liveBoard";
import { compositeScore, equalWeight, serverTop4Rate, serverWinRate } from "../src/domain/score";
import { emptyProgress, readProgress, recordBoard, syncClusters, writeProgress, progressToClusters } from "./collection-progress";
import { buildSampleDataset } from "./sample";
import {
  COLLECTION_SERVERS,
  CatalogMissingError,
  RiotAuthError,
  UPDATE_LIMITS,
  boardsFromMatch,
  catalogFromCdragon,
  catalogFromReference,
  createRiotClient,
  fetchRecentMatches,
  formatCohortCounts,
  formatTierCounts,
  isCompleteCollection,
  listEmeraldPlusCohorts,
  listStratifiedCohorts,
  planSampleOrder,
  rankFilterForCollectedPlayers,
  type CountedBoard,
  type GameCatalog,
} from "./riot";
import type { ArtifactStatsDoc } from "../src/domain/artifacts";
import type { Dataset, ServerId } from "../src/domain/types";
import {
  createArtifactAccumulator,
  finalizeArtifactStats,
  recordMatchArtifacts,
} from "./artifact-aggregator";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = path.join(root, "public", "data", "comps.json");
const artifactStatsPath = path.join(root, "public", "data", "artifact-stats.json");
const progressPath = path.join(root, ".cache", "collection-progress.json");
const collectionCompletePath = path.join(root, ".cache", ".collection-complete");
const referencePath = path.join(root, "public", "data", "reference.json");
const curatedGuidesPath = path.join(root, "public", "data", "curated-guides.json");

const CDRAGON_TFT = "https://raw.communitydragon.org/latest/cdragon/tft/zh_tw.json";

async function main(): Promise<void> {
  const forceSample = process.argv.includes("--sample");
  const apiKey = process.env.RIOT_API_KEY?.trim() ?? "";
  if (forceSample || !apiKey) {
    if (!apiKey && !forceSample && (await exists(outputPath))) {
      console.log("沒有 RIOT_API_KEY。保留現有的 public/data/comps.json，不呼叫 Riot API。");
      return;
    }
    if (!apiKey) {
      console.log("沒有 RIOT_API_KEY。寫入示範數據。");
    }
    await writeDataset(buildSampleDataset());
    console.log(`已寫入示範數據 ${outputPath}`);
    return;
  }

  try {
    await rm(collectionCompletePath, { force: true });
    const dataset = await buildRiotDataset(apiKey);
    if (!dataset) return;
    await writeDataset(dataset);
    await writeProgress(progressPath, emptyProgress());
    await mkdir(path.dirname(collectionCompletePath), { recursive: true });
    await writeFile(collectionCompletePath, "complete\n", "utf8");
    console.log(`已用 Riot 對局更新 ${outputPath}`);
  } catch (error) {
    if (error instanceof RiotAuthError || error instanceof CatalogMissingError) {
      console.error(error.message);
    } else if (error instanceof Error) {
      console.error(`更新失敗，既有資料保持不變：${error.message}`);
    } else {
      console.error("更新失敗，既有資料保持不變。");
    }
    process.exitCode = 1;
  }
}

async function loadCatalog(setId: string): Promise<GameCatalog> {
  try {
    const response = await fetch(CDRAGON_TFT);
    if (response.ok) {
      return catalogFromCdragon(
        (await response.json()) as Parameters<typeof catalogFromCdragon>[0],
        setId,
      );
    }
    console.warn(`Community Dragon 回應 ${response.status}，改用本地 reference.json 作為 ${setId} 目錄。`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`Community Dragon 尚未提供 ${setId}（${reason}），改用本地 reference.json。`);
  }
  const refDoc = JSON.parse(await readFile(referencePath, "utf8")) as Parameters<typeof catalogFromReference>[0];
  return catalogFromReference(refDoc, setId);
}

async function buildRiotDataset(apiKey: string): Promise<Dataset | null> {
  const setId = process.env.TFT_SET_ID?.trim() || "TFTSet19";
  const catalog = await loadCatalog(setId);
  const itemLabels = await loadItemLabelMap();
  const augmentNameMap = await loadAugmentNameMap();
  const curatedGuides = await loadCuratedGuides();
  const client = createRiotClient(apiKey);
  const patch = {
    balanceCutoff: process.env.HADES_BALANCE_CUTOFF?.trim() || null,
    windowEnd: process.env.HADES_WINDOW_END?.trim() || null,
  };
  const progress = await readProgress(progressPath, patch.balanceCutoff);
  const observed: Record<ServerId, number> = { TW2: 0, KR: 0, NA1: 0 };
  const startedAt = Date.now();
  const deadline = startedAt + UPDATE_LIMITS.runBudgetMs;
  const listingDeadline = startedAt + UPDATE_LIMITS.listingBudgetMs;
  if (!progress.listingComplete) {
    if (UPDATE_LIMITS.tierQuotas) {
      const listed = await listStratifiedCohorts(client, COLLECTION_SERVERS, UPDATE_LIMITS.tierQuotas, {
        shouldContinue: () => Date.now() < listingDeadline,
      });
      progress.cohorts = listed.cohorts;
      progress.openCursors = [];
      progress.knownPuuids = {
        TW2: listed.knownPuuidsByServer.TW2,
        NA1: listed.knownPuuidsByServer.NA1,
      };
      progress.listingComplete = listed.stopped === "complete";
      console.log(
        `分層名單（${listed.stopped}，${listed.requests} 次請求）：${formatCohortCounts(listed.cohorts)}（同階已知玩家 TW2 ${listed.knownPuuidsByServer.TW2.length} / NA1 ${listed.knownPuuidsByServer.NA1.length}）。`,
      );
    } else {
      const listed = await listEmeraldPlusCohorts(client, COLLECTION_SERVERS, {
        maxPlayersPerServer: UPDATE_LIMITS.maxPlayers,
        shouldContinue: () => Date.now() < listingDeadline,
        seedCohorts: progress.cohorts,
        resumeCursors: progress.openCursors.length > 0 ? progress.openCursors : undefined,
      });
      progress.cohorts = listed.cohorts;
      progress.openCursors = listed.openCursors;
      const listingDone =
        isCompleteCollection(listed.stopped, "complete") ||
        (UPDATE_LIMITS.maxPlayers != null && listed.stopped === "cap");
      progress.listingComplete = listingDone && listed.openCursors.length === 0;
      console.log(
        `名單（${listed.stopped}，${listed.requests} 次請求）：${formatCohortCounts(listed.cohorts)}。`,
      );
    }
    if (!progress.listingComplete) {
      await writeProgress(progressPath, progress);
      console.log("名單未完成。已記住目前頁面，保留現有的 public/data/comps.json，不把半套結果當全部翡翠以上。");
      return null;
    }
    await writeProgress(progressPath, progress);
  }
  const order = planSampleOrder(progress.cohorts);
  const puuidsByServer: Record<ServerId, Set<string>> = {
    TW2: new Set(progress.knownPuuids?.TW2 ?? []),
    KR: new Set(),
    NA1: new Set(progress.knownPuuids?.NA1 ?? []),
  };
  for (const cohort of progress.cohorts) {
    if (cohort.server === "KR") continue;
    for (const puuid of cohort.puuids) puuidsByServer[cohort.server].add(puuid);
  }
  const clusters = progressToClusters(progress);
  const sampleBoards = progress.sampleBoards;
  const samplePatchLabel = buildSampleDataset().meta.patch.label;
  const artifactIds = await loadArtifactIds();
  const artifactAcc = createArtifactAccumulator(
    await readPreviousArtifactStats(),
    samplePatchLabel,
    artifactIds,
  );
  const stats = await fetchRecentMatches(
    client,
    order.slice(progress.nextPlayer),
    UPDATE_LIMITS.matchesPerPlayer,
    {
      shouldContinue: () => Date.now() < deadline,
      onMatch: (player, match) => {
        const counted = boardsFromMatch(match, player.server, puuidsByServer[player.server], catalog, patch, false);
        for (const board of counted) recordBoard(clusters, sampleBoards, board);
        recordMatchArtifacts(artifactAcc, match, catalog, itemLabels, patch.balanceCutoff);
      },
    },
    progress.seenMatchIds,
  );
  progress.nextPlayer += stats.playersFetched;
  progress.seenMatchIds = { TW2: stats.seenMatchIds.TW2, NA1: stats.seenMatchIds.NA1 };
  progress.sampleBoards = sampleBoards;
  syncClusters(progress, clusters);
  console.log(
    `對局（${stats.stop}，${stats.requests} 次請求）：本輪 ${stats.playersFetched} 名，累計 ${progress.nextPlayer}/${order.length}，${formatTierCounts(stats.playersByTier)}。`,
  );
  const matchesComplete = stats.stop === "complete" && progress.nextPlayer >= order.length;
  if (!matchesComplete) {
    await writeProgress(progressPath, progress);
    console.log("對局未完成。已記住已收集的玩家，保留現有的 public/data/comps.json，不把半套結果當全部翡翠以上。");
    return null;
  }
  await writeArtifactStats(finalizeArtifactStats(artifactAcc));
  for (const cluster of clusters.values()) {
    for (const server of COLLECTION_SERVERS) observed[server] += cluster.servers[server].games;
  }
  const emeraldPlayers = order.filter((player) => player.tier === "EMERALD").length;
  const boards = sampleBoards;
  const boardsByCluster = new Map<string, CountedBoard[]>();
  for (const b of boards) {
    const list = boardsByCluster.get(b.clusterKey) ?? [];
    list.push(b);
    boardsByCluster.set(b.clusterKey, list);
  }
  const previous = await readPrevious();
  const prevScores = new Map<string, number>();
  for (const prevComp of previous?.comps ?? []) {
    const prevTop4 = equalWeight(prevComp.servers, serverTop4Rate);
    const prevWin = equalWeight(prevComp.servers, serverWinRate);
    prevScores.set(prevComp.clusterKey, compositeScore(prevTop4, prevWin));
  }
  const comps = [...clusters.values()]
    .filter((cluster) => Object.values(cluster.servers).some((stats) => stats.games > 0))
    .map((cluster) => {
      const curated = previous?.comps.find((comp) => comp.clusterKey === cluster.key);
      const carry = catalog.units[cluster.carryId];
      const carryName = carry?.name ?? cluster.carryId;
      const signatureTrait = catalog.traits[cluster.signatureId];
      const signatureName =
        cluster.signatureType === "trait" ? (signatureTrait?.name ?? cluster.signatureId) : cluster.signatureId;
      const guide = findCuratedGuide(curatedGuides, carryName, signatureName);
      const currentScore = compositeScore(
        equalWeight(cluster.servers, serverTop4Rate),
        equalWeight(cluster.servers, serverWinRate),
      );
      const trend = compTrend(currentScore, prevScores.get(cluster.key));
      return {
        id: curated?.id ?? cluster.key.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase(),
        name: curated?.name ?? `${signatureName}・${carryName}`,
        clusterKey: cluster.key,
        trend,
        carry: {
          id: cluster.carryId,
          name: carry?.name ?? cluster.carryId,
          icon: curated?.carry.icon ?? carry?.icon ?? null,
        },
        signature: curated?.signature ?? {
          type: cluster.signatureType,
          id: cluster.signatureId,
          name: signatureName,
          exclusive: cluster.signatureType === "augment",
          blurb: "由對局聚類得到的標記。",
          icon: signatureTrait?.icon ?? "",
        },
        servers: cluster.servers,
        ...(() => {
          const synth = synthesizeLiveCompDetails(
            boardsByCluster.get(cluster.key) ?? [],
            cluster.carryId,
            catalog,
            itemLabels,
            augmentNameMap,
          );
          return {
            board: guide?.board?.length ? guide.board : synth.board.length > 0 ? synth.board : (curated?.board ?? []),
            traits: synth.traits.length > 0 ? synth.traits : (curated?.traits ?? []),
            carryItems: synth.carryItems.length > 0 ? synth.carryItems : (curated?.carryItems ?? []),
            augments: curated && curated.augments.entries.length > 0 ? curated.augments : synth.augments,
            transitions: guide?.transitions?.length ? guide.transitions : (curated?.transitions ?? []),
            positioningNote: guide?.positioningNote ?? curated?.positioningNote,
          };
        })(),
        itemSets: curated?.itemSets ?? [],
        commitNote:
          guide?.commitNote ??
          curated?.commitNote ??
          "自動聚類結果。過渡棋盤和投入理由是推薦，官方對局 API 只有最終棋盤，這裡還沒有人工撰寫。",
      };
    });
  if (comps.length === 0) {
    throw new Error("這次沒有聚類到任何陣容，拒絕用空白資料覆蓋。");
  }
  const sample = buildSampleDataset();
  return {
    meta: {
      ...sample.meta,
      isSample: false,
      disclaimer: "",
      generatedAt: new Date().toISOString(),
      source: "riot",
      servers: [...COLLECTION_SERVERS],
      rankFilter: rankFilterForCollectedPlayers(emeraldPlayers),
      observedGames: observed,
      patch: {
        ...sample.meta.patch,
        setId,
        balanceCutoff: patch.balanceCutoff ?? sample.meta.patch.balanceCutoff,
        windowEnd: patch.windowEnd,
      },
    },
    comps,
  };
}

async function readPrevious(): Promise<Dataset | null> {
  try {
    return JSON.parse(await readFile(outputPath, "utf8")) as Dataset;
  } catch {
    return null;
  }
}

async function readPreviousArtifactStats(): Promise<ArtifactStatsDoc | null> {
  try {
    return JSON.parse(await readFile(artifactStatsPath, "utf8")) as ArtifactStatsDoc;
  } catch {
    return null;
  }
}

async function loadArtifactIds(): Promise<string[]> {
  try {
    const raw = JSON.parse(await readFile(referencePath, "utf8")) as {
      items?: { id: string; category?: string }[];
    };
    return (raw.items ?? [])
      .filter((item) => item.category === "奧恩神器與特殊裝備")
      .map((item) => item.id);
  } catch {
    return [];
  }
}

async function writeArtifactStats(doc: ArtifactStatsDoc): Promise<void> {
  await mkdir(path.dirname(artifactStatsPath), { recursive: true });
  const temporary = `${artifactStatsPath}.tmp`;
  await writeFile(temporary, `${JSON.stringify(doc, null, 2)}\n`, "utf8");
  await rename(temporary, artifactStatsPath);
}

async function writeDataset(dataset: Dataset): Promise<void> {
  await mkdir(path.dirname(outputPath), { recursive: true });
  const temporary = `${outputPath}.tmp`;
  await writeFile(temporary, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
  await rename(temporary, outputPath);
}

async function exists(file: string): Promise<boolean> {
  try {
    await readFile(file);
    return true;
  } catch {
    return false;
  }
}

void main();

async function loadItemLabelMap(): Promise<Map<string, ItemLabel>> {
  try {
    const ref = JSON.parse(await readFile(referencePath, "utf8")) as { items?: ItemLabelSource[] };
    return itemLabelMap(ref.items ?? []);
  } catch {
    return new Map();
  }
}

interface ItemLabelSource {
  id?: string;
  name?: string;
  icon?: string | null;
}

function classifyAugment(name: string, description = ""): "經濟" | "裝備" | "戰力" {
  const text = `${name} ${description}`;
  if (/(金幣|經驗|利息|刷新|重抽|升級|等級|經濟|連勝|連敗|商店|回合開始時獲得.*金)/.test(text)) {
    return "經濟";
  }
  if (/(裝備|組件|散件|鍛造器|紋章|徽章|神器|光明|竊賊手套|鍋鏟|煎鍋|成裝|道具)/.test(text)) {
    return "裝備";
  }
  return "戰力";
}

async function loadAugmentNameMap(): Promise<
  Map<string, { name: string; icon: string | null; category: "經濟" | "裝備" | "戰力" }>
> {
  const map = new Map<string, { name: string; icon: string | null; category: "經濟" | "裝備" | "戰力" }>();
  try {
    const ref = JSON.parse(await readFile(referencePath, "utf8")) as {
      augments?: { id?: string; name?: string; icon?: string | null; description?: string }[];
    };
    for (const augment of ref.augments ?? []) {
      if (!augment.id || !augment.name) continue;
      const entry = {
        name: augment.name,
        icon: augment.icon ?? null,
        category: classifyAugment(augment.name, augment.description ?? ""),
      };
      map.set(augment.id, entry);
      map.set(normItemCode(augment.id), entry);
    }
  } catch {
    // Reference augments are optional; raw ids stay visible until the file is present.
  }
  return map;
}

async function loadCuratedGuides(): Promise<CuratedGuide[]> {
  try {
    const parsed = JSON.parse(await readFile(curatedGuidesPath, "utf8")) as { guides?: CuratedGuide[] };
    return parsed.guides ?? [];
  } catch {
    return [];
  }
}

function synthesizeLiveCompDetails(
  clusterBoards: readonly CountedBoard[],
  carryId: string,
  catalog: Awaited<ReturnType<typeof loadCatalog>>,
  itemLabels: ReadonlyMap<string, ItemLabel>,
  augmentNameMap: ReadonlyMap<string, { name: string; icon: string | null; category: "經濟" | "裝備" | "戰力" }>,
) {
  const total = Math.max(1, clusterBoards.length);
  const unitCounts = new Map<string, { count: number; cost: number; starsSum: number }>();
  const itemCounts = new Map<string, number>();
  const augmentCounts = new Map<string, number>();

  for (const board of clusterBoards) {
    const seenUnits = new Set<string>();
    for (const unit of board.units) {
      if (seenUnits.has(unit.id)) continue;
      seenUnits.add(unit.id);
      const cur = unitCounts.get(unit.id) ?? { count: 0, cost: unit.cost, starsSum: 0 };
      cur.count += 1;
      cur.starsSum += unit.stars || 2;
      unitCounts.set(unit.id, cur);
    }
    for (const rawItem of board.carryItemNames) {
      const label = localizeItem(rawItem, itemLabels);
      itemCounts.set(label, (itemCounts.get(label) ?? 0) + 1);
    }
    for (const augmentId of board.augmentIds) {
      augmentCounts.set(augmentId, (augmentCounts.get(augmentId) ?? 0) + 1);
    }
  }

  const carryItems = [...itemCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({ name, rate: Number((count / total).toFixed(2)) }));

  const topUnits = [...unitCounts.entries()]
    .sort((a, b) => (a[0] === carryId ? -1 : b[0] === carryId ? 1 : b[1].count - a[1].count))
    .slice(0, 8);

  const traitNamesOf = new Map<string, string[]>();
  const draft = topUnits.map(([id, stats]) => {
    const meta = catalog.units[id];
    const name = meta?.name ?? id;
    traitNamesOf.set(
      id,
      (meta?.traits ?? []).map((traitId) => catalog.traits[traitId]?.name ?? traitId),
    );
    return {
      id,
      name,
      cost: meta?.cost ?? stats.cost,
      stars: Math.max(1, Math.min(3, Math.round(stats.starsSum / stats.count))) as 1 | 2 | 3,
      items: id === carryId ? carryItems.slice(0, 3).map((item) => item.name) : [],
      icon: meta?.icon ?? null,
    };
  });
  const board = layoutBoard(draft, carryId, (unit) => traitNamesOf.get(unit.id) ?? []);

  const traitCounts = new Map<string, number>();
  for (const [id] of topUnits) {
    const meta = catalog.units[id];
    for (const traitId of meta?.traits ?? []) {
      traitCounts.set(traitId, (traitCounts.get(traitId) ?? 0) + 1);
    }
  }
  const traits = [...traitCounts.entries()]
    .map(([traitId, count]) => {
      const meta = catalog.traits[traitId];
      return {
        id: traitId,
        name: meta?.name ?? traitId,
        count,
        countMode: "units" as const,
        breakpoints: meta?.breakpoints ?? [],
        unique: Boolean(meta?.unique),
      };
    })
    .filter((trait) => trait.breakpoints.length === 0 || trait.count >= trait.breakpoints[0]!)
    .sort((a, b) => b.count - a.count);

  const topAugments = [...augmentCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([rawId, count]) => {
      const meta = augmentNameMap.get(rawId) ?? augmentNameMap.get(normItemCode(rawId));
      return {
        name: meta?.name ?? rawId.replace(/^(DA_|TFT\d*_Augment_)/i, ""),
        category: meta?.category ?? ("戰力" as const),
        rate: Number((count / total).toFixed(2)),
        icon: meta?.icon ?? null,
      };
    });

  return {
    board,
    traits,
    carryItems,
    augments: {
      pattern: topAugments.length > 0 ? "對局高頻符文" : "未分類",
      entries: topAugments,
    },
  };
}


