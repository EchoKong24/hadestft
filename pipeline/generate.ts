import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compTrend } from "../src/domain/guide";
import { compositeScore, equalWeight, serverTop4Rate, serverWinRate } from "../src/domain/score";
import { buildSampleDataset } from "./sample";
import {
  CatalogMissingError,
  PLATFORMS,
  RiotAuthError,
  UPDATE_LIMITS,
  aggregateBoards,
  boardsFromMatch,
  catalogFromCdragon,
  catalogFromReference,
  createRiotClient,
  listDiamondPlusPuuids,
  recentMatchIds,
  takeNew,
  type CountedBoard,
  type GameCatalog,
  type MatchInfo,
} from "./riot";
import type { Dataset, ServerId } from "../src/domain/types";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = path.join(root, "public", "data", "comps.json");
const referencePath = path.join(root, "public", "data", "reference.json");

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
    const dataset = await buildRiotDataset(apiKey);
    await writeDataset(dataset);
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

async function buildRiotDataset(apiKey: string): Promise<Dataset> {
  const setId = process.env.TFT_SET_ID?.trim() || "TFTSet19";
  const catalog = await loadCatalog(setId);
  const client = createRiotClient(apiKey);
  const patch = {
    balanceCutoff: process.env.HADES_BALANCE_CUTOFF?.trim() || null,
    windowEnd: process.env.HADES_WINDOW_END?.trim() || null,
  };
  const boards: CountedBoard[] = [];
  const observed: Record<ServerId, number> = { TW2: 0, KR: 0, NA1: 0 };
  for (const server of ["TW2", "KR", "NA1"] as const) {
    const puuids = await listDiamondPlusPuuids(client, server, UPDATE_LIMITS.maxPlayers);
    const diamond = new Set(puuids);
    const seenMatches = new Set<string>();
    const host = PLATFORMS[server].regional;
    for (const puuid of puuids) {
      const ids = await recentMatchIds(client, server, puuid, UPDATE_LIMITS.matchesPerPlayer);
      for (const matchId of ids) {
        if (!takeNew(seenMatches, matchId)) continue;
        const match = await client.getJson<{ info?: MatchInfo }>(
          `https://${host}/tft/match/v1/matches/${matchId}`,
        );
        const counted = boardsFromMatch(match, server, diamond, catalog, patch, true);
        observed[server] += counted.length;
        boards.push(...counted);
      }
    }
  }
  const clusters = aggregateBoards(boards);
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
      const signatureTrait = catalog.traits[cluster.signatureId];
      const signatureName =
        cluster.signatureType === "trait" ? (signatureTrait?.name ?? cluster.signatureId) : cluster.signatureId;
      const currentScore = compositeScore(
        equalWeight(cluster.servers, serverTop4Rate),
        equalWeight(cluster.servers, serverWinRate),
      );
      const trend = compTrend(currentScore, prevScores.get(cluster.key));
      return {
        id: curated?.id ?? cluster.key.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase(),
        name: curated?.name ?? `${signatureName}・${carry?.name ?? cluster.carryId}`,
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
          const synth = synthesizeLiveCompDetails(boardsByCluster.get(cluster.key) ?? [], cluster.carryId, catalog);
          return {
            board: curated && curated.board.length > 0 ? curated.board : synth.board,
            traits: curated && curated.traits.length > 0 ? curated.traits : synth.traits,
            carryItems: curated && curated.carryItems.length > 0 ? curated.carryItems : synth.carryItems,
          };
        })(),
        itemSets: curated?.itemSets ?? [],
        augments: curated?.augments ?? { pattern: "未分類", entries: [] },
        transitions: curated?.transitions ?? [],
        commitNote:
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

async function writeDataset(dataset: Dataset): Promise<void> {
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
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

function synthesizeLiveCompDetails(
  clusterBoards: readonly CountedBoard[],
  carryId: string,
  catalog: Awaited<ReturnType<typeof loadCatalog>>,
) {
  const total = Math.max(1, clusterBoards.length);
  const unitCounts = new Map<string, { count: number; cost: number; starsSum: number }>();
  const itemCounts = new Map<string, number>();

  for (const b of clusterBoards) {
    const seenUnits = new Set<string>();
    for (const u of b.units) {
      if (seenUnits.has(u.id)) continue;
      seenUnits.add(u.id);
      const cur = unitCounts.get(u.id) ?? { count: 0, cost: u.cost, starsSum: 0 };
      cur.count += 1;
      cur.starsSum += u.stars || 2;
      unitCounts.set(u.id, cur);
    }
    for (const itemName of b.carryItemNames) {
      itemCounts.set(itemName, (itemCounts.get(itemName) ?? 0) + 1);
    }
  }

  const carryItems = [...itemCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, cnt]) => ({ name, rate: Number((cnt / total).toFixed(2)) }));

  const topUnits = [...unitCounts.entries()]
    .sort((a, b) => (a[0] === carryId ? -1 : b[0] === carryId ? 1 : b[1].count - a[1].count))
    .slice(0, 8);

  const board = topUnits.map(([id, stats], idx) => {
    const meta = catalog.units[id];
    const isCarry = id === carryId;
    const row = isCarry ? 3 : idx < 4 ? 0 : 3;
    const col = isCarry ? 0 : idx < 4 ? idx + 1 : Math.min(6, idx - 2);
    return {
      id,
      name: meta?.name ?? id,
      cost: meta?.cost ?? stats.cost,
      stars: Math.max(1, Math.min(3, Math.round(stats.starsSum / stats.count))) as 1 | 2 | 3,
      items: isCarry ? carryItems.slice(0, 3).map((x) => x.name) : [],
      icon: meta?.icon ?? null,
      row,
      col,
    };
  });

  const traitCounts = new Map<string, number>();
  for (const [id] of topUnits) {
    const meta = catalog.units[id];
    for (const tId of meta?.traits ?? []) {
      traitCounts.set(tId, (traitCounts.get(tId) ?? 0) + 1);
    }
  }
  const traits = [...traitCounts.entries()]
    .map(([tId, count]) => {
      const meta = catalog.traits[tId];
      return {
        id: tId,
        name: meta?.name ?? tId,
        count,
        countMode: "units" as const,
        breakpoints: meta?.breakpoints ?? [],
        unique: Boolean(meta?.unique),
      };
    })
    .filter((t) => t.breakpoints.length === 0 || t.count >= t.breakpoints[0]!)
    .sort((a, b) => b.count - a.count);

  return { board, traits, carryItems };
}
