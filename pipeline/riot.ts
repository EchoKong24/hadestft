import { clusterBoard, type ClusterInput, type ClusterUnit, scoreItemForCarry } from "../src/domain/cluster";
import type { ServerId, ServerStats } from "../src/domain/types";

export const PLATFORMS: Record<ServerId, { platform: string; regional: string }> = {
  TW2: { platform: "tw2.api.riotgames.com", regional: "sea.api.riotgames.com" },
  KR: { platform: "kr.api.riotgames.com", regional: "asia.api.riotgames.com" },
  NA1: { platform: "na1.api.riotgames.com", regional: "americas.api.riotgames.com" },
};

export const RANKED_QUEUE = 1100;

export class RiotAuthError extends Error {
  constructor() {
    super(
      "Riot API 拒絕了這把金鑰（401 或 403）。開發金鑰每 24 小時失效，而且官方不能自動續期。既有的靜態資料會原封保留。",
    );
    this.name = "RiotAuthError";
  }
}

export class RiotRateLimitError extends Error {
  constructor() {
    super("Riot API 速率限制持續觸發，已停止抓取並保留目前收集到的對局。");
    this.name = "RiotRateLimitError";
  }
}

export class CatalogMissingError extends Error {
  constructor(setId: string, available: string[]) {
    super(
      `公開的 Community Dragon 資料裡找不到 ${setId}。目前看得到：${available.slice(0, 12).join(", ") || "無"}。不會覆寫既有資料。`,
    );
    this.name = "CatalogMissingError";
  }
}

export interface PatchCutoff {
  balanceCutoff: string | null;
  windowEnd: string | null;
}

/** B-patches often keep game_version unchanged, so the manual cutoff is the split. */
export function inPatchWindow(gameDatetimeMs: number, patch: PatchCutoff): boolean {
  if (patch.balanceCutoff) {
    const start = Date.parse(patch.balanceCutoff);
    if (Number.isFinite(start) && gameDatetimeMs < start) return false;
  }
  if (patch.windowEnd) {
    const end = Date.parse(patch.windowEnd);
    if (Number.isFinite(end) && gameDatetimeMs > end) return false;
  }
  return true;
}

export interface CatalogUnit {
  id: string;
  name: string;
  cost: number;
  traits: string[];
  icon: string | null;
}

export interface CatalogTrait {
  id: string;
  name: string;
  breakpoints: number[];
  unique: boolean;
  /** Public TFT JSON does not reliably label origin versus class. */
  kind: "band" | "class" | "unique";
  icon?: string | null;
}

export interface GameCatalog {
  setId: string;
  units: Record<string, CatalogUnit>;
  traits: Record<string, CatalogTrait>;
  exclusiveAugments: Record<string, string>;
}

interface RawChampion {
  apiName?: string;
  name?: string;
  cost?: number;
  traits?: string[];
}

interface RawTrait {
  apiName?: string;
  name?: string;
  effects?: { minUnits?: number }[];
}

interface RawSet {
  mutator?: string;
  name?: string;
  champions?: RawChampion[];
  traits?: RawTrait[];
}

interface ReferenceDocument {
  champions?: { id: string; name: string; cost: number; icon?: string | null; traits?: string[] }[];
  traits?: {
    id: string;
    name: string;
    icon?: string | null;
    breakpoints?: { level: string; effect: string }[] | null;
  }[];
}

export function catalogFromCdragon(document: { setData?: RawSet[] }, setId: string): GameCatalog {
  const sets = document.setData ?? [];
  const found = sets.find((set) => set.mutator === setId || set.name === setId);
  if (!found) {
    throw new CatalogMissingError(
      setId,
      sets.map((set) => set.mutator || set.name || "").filter(Boolean),
    );
  }
  const traits: Record<string, CatalogTrait> = {};
  for (const trait of found.traits ?? []) {
    if (!trait.apiName || !trait.name) continue;
    const breakpoints = (trait.effects ?? [])
      .map((effect) => effect.minUnits)
      .filter((value): value is number => typeof value === "number" && value > 0 && value < 30);
    traits[trait.apiName] = {
      id: trait.apiName,
      name: trait.name,
      breakpoints: breakpoints.length > 0 ? breakpoints : [1],
      unique: false,
      kind: "band",
    };
  }
  const units: Record<string, CatalogUnit> = {};
  const traitUsers = new Map<string, number>();
  for (const champion of found.champions ?? []) {
    if (!champion.apiName || !champion.name || !champion.cost || champion.cost > 7) continue;
    const traitIds = (champion.traits ?? [])
      .map((token) => resolveTraitId(token, traits))
      .filter((id): id is string => Boolean(id));
    units[champion.apiName] = {
      id: champion.apiName,
      name: champion.name,
      cost: champion.cost,
      traits: traitIds,
      icon: null,
    };
    for (const traitId of new Set(traitIds)) {
      traitUsers.set(traitId, (traitUsers.get(traitId) ?? 0) + 1);
    }
  }
  for (const [traitId, users] of traitUsers) {
    if (users === 1 && traits[traitId]) {
      traits[traitId] = { ...traits[traitId], unique: true, kind: "unique" };
    }
  }
  return { setId, units, traits, exclusiveAugments: {} };
}

/** Fallback catalog built from local public/data/reference.json when CDragon lacks Set 19. */
export function catalogFromReference(document: ReferenceDocument, setId: string): GameCatalog {
  const traits: Record<string, CatalogTrait> = {};
  for (const trait of document.traits ?? []) {
    if (!trait.id || !trait.name) continue;
    const parsed = [
      ...new Set(
        (trait.breakpoints ?? [])
          .map((bp) => Number(bp.level.match(/\d+/)?.[0] ?? ""))
          .filter((value) => Number.isFinite(value) && value > 0 && value < 30),
      ),
    ].sort((a, b) => a - b);
    traits[trait.id] = {
      id: trait.id,
      name: trait.name,
      breakpoints: parsed.length > 0 ? parsed : [1],
      unique: false,
      kind: "band",
      icon: trait.icon ?? null,
    };
  }
  const units: Record<string, CatalogUnit> = {};
  const traitUsers = new Map<string, number>();
  for (const champion of document.champions ?? []) {
    if (!champion.id || !champion.name || !champion.cost || champion.cost > 7) continue;
    const traitIds = (champion.traits ?? [])
      .map((token) => resolveTraitId(token, traits))
      .filter((id): id is string => Boolean(id));
    units[champion.id] = {
      id: champion.id,
      name: champion.name,
      cost: champion.cost,
      traits: traitIds,
      icon: champion.icon ?? null,
    };
    for (const traitId of new Set(traitIds)) {
      traitUsers.set(traitId, (traitUsers.get(traitId) ?? 0) + 1);
    }
  }
  for (const [traitId, users] of traitUsers) {
    if (users === 1 && traits[traitId]) {
      traits[traitId] = { ...traits[traitId], unique: true, kind: "unique" };
    }
  }
  return { setId, units, traits, exclusiveAugments: {} };
}

function normalizeToken(raw: string): string {
  return raw
    .replace(/^(DA_|TFT\d*_)/i, "")
    .replace(/(19|UniqueTrait)$/i, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
}

function resolveTraitId(token: string, traits: Record<string, CatalogTrait>): string | null {
  if (traits[token]) return token;
  const byName = Object.values(traits).find((trait) => trait.name === token);
  if (byName) return byName.id;
  const needle = normalizeToken(token);
  if (!needle) return null;
  const byNorm = Object.values(traits).find((trait) => normalizeToken(trait.id) === needle);
  return byNorm?.id ?? null;
}

function resolveUnit(catalog: GameCatalog, characterId: string): CatalogUnit | undefined {
  if (catalog.units[characterId]) return catalog.units[characterId];
  const needle = normalizeToken(characterId);
  if (!needle) return undefined;
  return Object.values(catalog.units).find((unit) => normalizeToken(unit.id) === needle);
}

interface MatchUnit {
  character_id?: string;
  itemNames?: string[];
  tier?: number;
  // tft-match-v1 UnitDto has no cell, hex, or board coordinate.
}

interface MatchTrait {
  name?: string;
  num_units?: number;
  tier_current?: number;
}

interface MatchParticipant {
  puuid?: string;
  placement?: number;
  augments?: string[];
  traits?: MatchTrait[];
  units?: MatchUnit[];
}

export function takeNew(seen: Set<string>, id: string): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  return true;
}

export interface MatchInfo {
  game_datetime?: number;
  queue_id?: number;
  participants?: MatchParticipant[];
}

export interface CountedBoard {
  server: ServerId;
  puuid: string;
  placement: number;
  clusterKey: string;
  carryId: string;
  signatureType: "trait" | "augment";
  signatureId: string;
  units: ClusterUnit[];
  augmentIds: string[];
  carryItemNames: string[];
}

export function boardsFromMatch(
  match: { info?: MatchInfo },
  server: ServerId,
  diamondPuuids: ReadonlySet<string>,
  catalog: GameCatalog,
  patch: PatchCutoff,
  includeAllLobby = false,
): CountedBoard[] {
  const info = match.info;
  if (!info || info.queue_id !== RANKED_QUEUE) return [];
  if (typeof info.game_datetime !== "number" || !inPatchWindow(info.game_datetime, patch)) return [];
  const participants = info.participants ?? [];
  if (includeAllLobby && !participants.some((p) => p.puuid && diamondPuuids.has(p.puuid))) return [];
  const boards: CountedBoard[] = [];
  for (const participant of participants) {
    if (!participant.puuid) continue;
    if (!includeAllLobby && !diamondPuuids.has(participant.puuid)) continue;
    if (typeof participant.placement !== "number") continue;
    const input = participantToCluster(participant, catalog);
    if (input.units.length === 0) continue;
    let clustered;
    try {
      clustered = clusterBoard(input);
    } catch {
      continue;
    }
    const carry = input.units.find((unit) => unit.id === clustered.carryId);
    boards.push({
      server,
      puuid: participant.puuid,
      placement: participant.placement,
      clusterKey: clustered.key,
      carryId: clustered.carryId,
      signatureType: clustered.signature.type,
      signatureId: clustered.signature.id,
      units: input.units,
      augmentIds: participant.augments ?? [],
      carryItemNames: carry ? carryItems(participant, carry.id) : [],
    });
  }
  return boards;
}

function participantToCluster(participant: MatchParticipant, catalog: GameCatalog): ClusterInput {
  const units: ClusterUnit[] = [];
  for (const unit of participant.units ?? []) {
    if (!unit.character_id) continue;
    const known = resolveUnit(catalog, unit.character_id);
    if (!known) continue;
    const equipped = unit.itemNames ?? [];
    const carryScore = equipped.reduce((sum, itemName) => sum + scoreItemForCarry(itemName), 0);
    units.push({
      id: known.id,
      cost: known.cost,
      stars: unit.tier ?? 1,
      itemCount: equipped.length,
      carryScore,
      traitIds: known.traits,
    });
  }
  const present = new Set(units.map((unit) => unit.id));
  const traitCounts = new Map<string, number>();
  for (const unit of units) {
    for (const traitId of unit.traitIds) {
      traitCounts.set(traitId, (traitCounts.get(traitId) ?? 0) + 1);
    }
  }
  const traitsActive = [...traitCounts.entries()].flatMap(([id, unitCount]) => {
    const meta = catalog.traits[id];
    if (!meta) return [];
    const listed = (participant.traits ?? []).find(
      (trait) => trait.name && resolveTraitId(trait.name, catalog.traits) === id,
    );
    const count = listed?.num_units ?? unitCount;
    if (count < meta.breakpoints[0]!) return [];
    const tier = listed?.tier_current ?? meta.breakpoints.filter((breakpoint) => count >= breakpoint).length;
    return [
      {
        id,
        kind: meta.kind,
        unique: meta.unique,
        tier,
        unitCount: count,
      },
    ];
  });
  const augments = (participant.augments ?? []).map((id) => ({
    id,
    exclusiveTo: ownsExclusive(catalog, id, present),
  }));
  return { units, traitsActive, augments };
}

function ownsExclusive(catalog: GameCatalog, augmentId: string, present: Set<string>): string | undefined {
  const owner = catalog.exclusiveAugments[augmentId];
  if (owner && present.has(owner)) return owner;
  return undefined;
}

function carryItems(participant: MatchParticipant, carryId: string): string[] {
  const needle = normalizeToken(carryId);
  const unit = (participant.units ?? []).find(
    (candidate) =>
      candidate.character_id === carryId ||
      (candidate.character_id ? normalizeToken(candidate.character_id) === needle : false),
  );
  return unit?.itemNames ?? [];
}

export interface ClusterTotals {
  key: string;
  carryId: string;
  signatureType: "trait" | "augment";
  signatureId: string;
  servers: Record<ServerId, ServerStats>;
  players: Record<ServerId, Set<string>>;
}

export function emptyServers(): Record<ServerId, ServerStats> {
  return {
    TW2: { games: 0, wins: 0, top4: 0, placementSum: 0, uniquePlayers: 0 },
    KR: { games: 0, wins: 0, top4: 0, placementSum: 0, uniquePlayers: 0 },
    NA1: { games: 0, wins: 0, top4: 0, placementSum: 0, uniquePlayers: 0 },
  };
}

export function aggregateBoards(boards: CountedBoard[]): Map<string, ClusterTotals> {
  const clusters = new Map<string, ClusterTotals>();
  for (const board of boards) {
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
    clusters.set(board.clusterKey, existing);
  }
  for (const cluster of clusters.values()) {
    for (const server of ["TW2", "KR", "NA1"] as const) {
      cluster.servers[server].uniquePlayers = cluster.players[server].size;
    }
  }
  return clusters;
}

export interface RiotClient {
  getJson<T>(url: string): Promise<T>;
}

export function createRiotClient(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  minIntervalMs = fetchImpl === fetch ? 1250 : 0,
): RiotClient {
  const lastByHost = new Map<string, number>();
  // Development keys allow 100 requests per 2 minutes for the whole key, not per host.
  // 1250ms between any two calls stays under that (96 per 2 minutes) when tiers and servers alternate.
  let lastGlobal = 0;
  return {
    async getJson<T>(url: string): Promise<T> {
      const host = new URL(url).host;
      let attempt = 0;
      while (true) {
        if (minIntervalMs > 0) {
          const prev = Math.max(lastByHost.get(host) ?? 0, lastGlobal);
          const wait = prev + minIntervalMs - Date.now();
          if (wait > 0) await delay(wait);
          const now = Date.now();
          lastByHost.set(host, now);
          lastGlobal = now;
        }
        const response = await fetchImpl(url, {
          headers: { "X-Riot-Token": apiKey },
        });
        if (response.status === 401 || response.status === 403) throw new RiotAuthError();
        if (response.status === 429 && attempt < 6) {
          const retryAfter = Number(response.headers.get("Retry-After") ?? "2");
          const seconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 2;
          await delay(Math.min(seconds, 60) * 1000);
          attempt += 1;
          continue;
        }
        if (response.status === 429) throw new RiotRateLimitError();
        if (!response.ok) {
          throw new Error(`Riot API ${response.status} ${url.split("?")[0]}`);
        }
        return (await response.json()) as T;
      }
    },
  };
}

export const COLLECTION_SERVERS = ["TW2", "NA1"] as const;

export const RANK_TIERS = ["CHALLENGER", "GRANDMASTER", "MASTER", "DIAMOND", "EMERALD"] as const;
export type RankTier = (typeof RANK_TIERS)[number];

const APEX_LADDERS: readonly { league: string; tier: RankTier }[] = [
  { league: "challenger", tier: "CHALLENGER" },
  { league: "grandmaster", tier: "GRANDMASTER" },
  { league: "master", tier: "MASTER" },
];
/** Diamond stays. Emerald is paginated with it; diamond alone is too thin a sample. */
const PAGINATED_TIERS = ["DIAMOND", "EMERALD"] as const;
const DIVISIONS = ["I", "II", "III", "IV"] as const;

export interface RankedCohort {
  server: ServerId;
  tier: RankTier;
  puuids: string[];
}

export interface LadderCursor {
  server: ServerId;
  tier: "DIAMOND" | "EMERALD";
  division: "I" | "II" | "III" | "IV";
  page: number;
}

export interface ListRankedResult {
  cohorts: RankedCohort[];
  stopped: "complete" | "time" | "rate" | "cap";
  requests: number;
  /** Pages that still have players. Empty once every division has ended. */
  openCursors: LadderCursor[];
}

export interface SampledPlayer {
  server: ServerId;
  tier: RankTier;
  puuid: string;
}

function platformUrl(server: ServerId, pathAndQuery: string): string {
  return `https://${PLATFORMS[server].platform}${pathAndQuery}`;
}

/**
 * Lists Challenger through Emerald.
 * No player cap and no page cap unless maxPlayersPerServer is set.
 * Diamond and Emerald pages rotate together, and stop only on an empty page,
 * a page that adds nobody new, the optional cap, or shouldContinue() === false.
 */
export async function listEmeraldPlusCohorts(
  client: RiotClient,
  servers: readonly ServerId[],
  options: {
    maxPlayersPerServer?: number;
    shouldContinue?: () => boolean;
    seedCohorts?: readonly RankedCohort[];
    /** When set, apex ladders are already stored and these pages continue. */
    resumeCursors?: readonly LadderCursor[];
  } = {},
): Promise<ListRankedResult> {
  const shouldContinue = options.shouldContinue ?? (() => true);
  const maxPlayers = options.maxPlayersPerServer;
  const limited = maxPlayers != null && Number.isFinite(maxPlayers) && maxPlayers > 0;
  const cohorts = new Map<string, RankedCohort>();
  const seen = new Map<ServerId, Set<string>>();
  let requests = 0;
  let stopped: ListRankedResult["stopped"] = "complete";
  let hitCap = false;
  const cursors: {
    server: ServerId;
    tier: (typeof PAGINATED_TIERS)[number];
    division: (typeof DIVISIONS)[number];
    page: number;
    done: boolean;
  }[] = (options.resumeCursors ?? []).map((cursor) => ({ ...cursor, done: false }));

  const reachedCap = (server: ServerId): boolean => limited && (seen.get(server)?.size ?? 0) >= (maxPlayers ?? 0);

  const push = (server: ServerId, tier: RankTier, entries: readonly { puuid?: string }[]) => {
    let bag = seen.get(server);
    if (!bag) {
      bag = new Set();
      seen.set(server, bag);
    }
    for (const entry of entries) {
      if (reachedCap(server)) return;
      if (!entry.puuid || bag.has(entry.puuid)) continue;
      bag.add(entry.puuid);
      const key = `${server}:${tier}`;
      let cohort = cohorts.get(key);
      if (!cohort) {
        cohort = { server, tier, puuids: [] };
        cohorts.set(key, cohort);
      }
      cohort.puuids.push(entry.puuid);
    }
  };

  const read = async <T,>(url: string): Promise<T> => {
    requests += 1;
    return client.getJson<T>(url);
  };
  for (const cohort of options.seedCohorts ?? []) {
    push(cohort.server, cohort.tier, cohort.puuids.map((puuid) => ({ puuid })));
  }

  try {
    if (!options.resumeCursors) {
    for (const ladder of APEX_LADDERS) {
      for (const server of servers) {
        if (reachedCap(server)) {
          hitCap = true;
          continue;
        }
        if (!shouldContinue()) {
          stopped = "time";
          break;
        }
        const body = await read<{ entries?: { puuid?: string }[] }>(
          platformUrl(server, `/tft/league/v1/${ladder.league}`),
        );
        push(server, ladder.tier, body.entries ?? []);
        if (reachedCap(server)) hitCap = true;
      }
      if (stopped === "time") break;
    }
    }

    if (stopped !== "time" && cursors.length === 0 && !options.resumeCursors) {
      for (const division of DIVISIONS) {
        for (const tier of PAGINATED_TIERS) {
          for (const server of servers) {
            cursors.push({ server, tier, division, page: 1, done: reachedCap(server) });
          }
        }
      }
    }
    if (stopped !== "time") {
      let stopPaging = false;
      while (cursors.some((cursor) => !cursor.done) && !stopPaging) {
        for (const cursor of cursors) {
          if (cursor.done) continue;
          if (reachedCap(cursor.server)) {
            cursor.done = true;
            hitCap = true;
            continue;
          }
          if (!shouldContinue()) {
            stopped = "time";
            stopPaging = true;
            break;
          }
          const entries = await read<unknown>(
            platformUrl(
              cursor.server,
              `/tft/league/v1/entries/${cursor.tier}/${cursor.division}?page=${cursor.page}`,
            ),
          );
          if (!Array.isArray(entries)) {
            throw new Error(`Riot league entries 不是陣列：${cursor.tier} ${cursor.division} page ${cursor.page}`);
          }
          if (entries.length === 0) {
            cursor.done = true;
            continue;
          }
          const before = seen.get(cursor.server)?.size ?? 0;
          push(cursor.server, cursor.tier, entries as { puuid?: string }[]);
          const after = seen.get(cursor.server)?.size ?? 0;
          if (after === before || reachedCap(cursor.server)) {
            if (reachedCap(cursor.server)) hitCap = true;
            cursor.done = true;
            continue;
          }
          cursor.page += 1;
        }
      }
    }
  } catch (error) {
    if (error instanceof RiotRateLimitError) stopped = "rate";
    else throw error;
  }
  if (stopped === "complete" && hitCap) stopped = "cap";
  const openCursors: LadderCursor[] = cursors
    .filter((cursor) => !cursor.done)
    .map(({ server, tier, division, page }) => ({ server, tier, division, page }));
  return { cohorts: [...cohorts.values()], stopped, requests, openCursors };
}

export type TierQuotas = Partial<Record<RankTier, number>>;

/** Parse e.g. "CHALLENGER:25,GRANDMASTER:25,MASTER:25,DIAMOND:25" into positive per-tier quotas. */
export function parseTierQuotas(raw: string | undefined): TierQuotas | undefined {
  if (!raw?.trim()) return undefined;
  const quotas: TierQuotas = {};
  let total = 0;
  for (const part of raw.split(",")) {
    const [tierRaw, countRaw] = part.split(":").map((s) => s.trim());
    if (!tierRaw || !countRaw) continue;
    const upper = tierRaw.toUpperCase() as RankTier;
    if (!RANK_TIERS.includes(upper)) continue;
    const n = Number(countRaw);
    if (!Number.isFinite(n) || n <= 0) continue;
    quotas[upper] = Math.floor(n);
    total += Math.floor(n);
  }
  return total > 0 ? quotas : undefined;
}

export interface StratifiedListResult {
  cohorts: RankedCohort[];
  knownPuuidsByServer: Record<ServerId, string[]>;
  stopped: "complete" | "time" | "rate";
  requests: number;
}

/**
 * Fetches a stratified sample per server (e.g. 25 Challenger + 25 GM + 25 Master + 25 Diamond = 100).
 * Records all PUUIDs returned from the fetched ladder endpoints in knownPuuidsByServer so lobby-mates
 * at those ranks are also counted in boardsFromMatch with zero extra API calls.
 */
export async function listStratifiedCohorts(
  client: RiotClient,
  servers: readonly ServerId[],
  tierQuotas: TierQuotas,
  options: { shouldContinue?: () => boolean } = {},
): Promise<StratifiedListResult> {
  const shouldContinue = options.shouldContinue ?? (() => true);
  const cohorts: RankedCohort[] = [];
  const knownPuuidsByServer: Record<ServerId, string[]> = { TW2: [], KR: [], NA1: [] };
  let requests = 0;
  let stopped: StratifiedListResult["stopped"] = "complete";

  const read = async <T,>(url: string): Promise<T> => {
    requests += 1;
    return client.getJson<T>(url);
  };

  try {
    for (const server of servers) {
      const known = new Set<string>();
      const selected = new Set<string>();
      const pools = new Map<RankTier, string[]>();

      for (const ladder of APEX_LADDERS) {
        const quota = tierQuotas[ladder.tier] ?? 0;
        if (quota <= 0) continue;
        if (!shouldContinue()) {
          stopped = "time";
          break;
        }
        const body = await read<{ entries?: { puuid?: string; leaguePoints?: number }[] }>(
          platformUrl(server, `/tft/league/v1/${ladder.league}`),
        );
        const sorted = [...(body.entries ?? [])].sort((a, b) => (b.leaguePoints ?? 0) - (a.leaguePoints ?? 0));
        const pool: string[] = [];
        for (const entry of sorted) {
          if (!entry.puuid || known.has(entry.puuid)) continue;
          known.add(entry.puuid);
          pool.push(entry.puuid);
        }
        pools.set(ladder.tier, pool);
      }
      if (stopped === "time") break;

      for (const tier of PAGINATED_TIERS) {
        const quota = tierQuotas[tier] ?? 0;
        if (quota <= 0) continue;
        const pool: string[] = [];
        for (const division of DIVISIONS) {
          if (pool.length >= quota) break;
          if (!shouldContinue()) {
            stopped = "time";
            break;
          }
          const entries = await read<unknown>(
            platformUrl(server, `/tft/league/v1/entries/${tier}/${division}?page=1`),
          );
          if (!Array.isArray(entries)) {
            throw new Error(`Riot league entries 不是陣列：${tier} ${division} page 1`);
          }
          for (const entry of entries as { puuid?: string }[]) {
            if (!entry.puuid || known.has(entry.puuid)) continue;
            known.add(entry.puuid);
            pool.push(entry.puuid);
          }
        }
        pools.set(tier, pool);
        if (stopped === "time") break;
      }
      if (stopped === "time") break;

      knownPuuidsByServer[server] = [...known];

      const pickedByTier = new Map<RankTier, string[]>();
      let shortfall = 0;
      for (const tier of RANK_TIERS) {
        const quota = tierQuotas[tier] ?? 0;
        if (quota <= 0) continue;
        const pool = pools.get(tier) ?? [];
        const take: string[] = [];
        for (const puuid of pool) {
          if (take.length >= quota) break;
          if (selected.has(puuid)) continue;
          selected.add(puuid);
          take.push(puuid);
        }
        pickedByTier.set(tier, take);
        if (take.length < quota) shortfall += quota - take.length;
      }

      // If an apex tier had fewer players than its quota (e.g. early season), backfill from other fetched tiers.
      if (shortfall > 0) {
        for (const tier of RANK_TIERS) {
          if (shortfall <= 0) break;
          const pool = pools.get(tier) ?? [];
          const take = pickedByTier.get(tier) ?? [];
          for (const puuid of pool) {
            if (shortfall <= 0) break;
            if (selected.has(puuid)) continue;
            selected.add(puuid);
            take.push(puuid);
            shortfall -= 1;
          }
          if (take.length > 0) pickedByTier.set(tier, take);
        }
      }

      for (const tier of RANK_TIERS) {
        const puuids = pickedByTier.get(tier);
        if (puuids && puuids.length > 0) {
          cohorts.push({ server, tier, puuids });
        }
      }
    }
  } catch (error) {
    if (error instanceof RiotRateLimitError) stopped = "rate";
    else throw error;
  }

  return { cohorts, knownPuuidsByServer, stopped, requests };
}

/** One player from each server and tier, then the next, so a short run still reaches Emerald. */
export function planSampleOrder(cohorts: readonly RankedCohort[]): SampledPlayer[] {
  const groups: SampledPlayer[][] = [];
  for (const server of COLLECTION_SERVERS) {
    for (const tier of RANK_TIERS) {
      const cohort = cohorts.find((item) => item.server === server && item.tier === tier);
      if (!cohort || cohort.puuids.length === 0) continue;
      groups.push(cohort.puuids.map((puuid) => ({ server, tier, puuid })));
    }
  }
  return roundRobin(groups);
}

export function roundRobin<T>(groups: readonly (readonly T[])[]): T[] {
  const cursors = groups.map(() => 0);
  const total = groups.reduce((sum, group) => sum + group.length, 0);
  const result: T[] = [];
  while (result.length < total) {
    for (let index = 0; index < groups.length; index += 1) {
      const cursor = cursors[index] ?? 0;
      const group = groups[index] ?? [];
      if (cursor >= group.length) continue;
      const item = group[cursor];
      if (item !== undefined) result.push(item);
      cursors[index] = cursor + 1;
    }
  }
  return result;
}

export function formatCohortCounts(cohorts: readonly RankedCohort[]): string {
  const parts: string[] = [];
  for (const server of ["TW2", "KR", "NA1"] as const) {
    const bits: string[] = [];
    for (const tier of RANK_TIERS) {
      const count = cohorts.find((cohort) => cohort.server === server && cohort.tier === tier)?.puuids.length ?? 0;
      if (count === 0) continue;
      bits.push(`${tier} ${count}`);
    }
    if (bits.length > 0) parts.push(`${server} ${bits.join(", ")}`);
  }
  return parts.join("；") || "無";
}

export function formatTierCounts(counts: Readonly<Record<RankTier, number>>): string {
  return RANK_TIERS.map((tier) => `${tier} ${counts[tier]}`).join(", ");
}

/** Only a finished ladder and a finished match pass may replace comps.json. */
export function isCompleteCollection(
  listingStopped: ListRankedResult["stopped"],
  matchStop: MatchFetchStats["stop"],
): boolean {
  return listingStopped === "complete" && matchStop === "complete";
}

/** Emerald+ only when this run actually fetched Emerald players. Otherwise the label stays Diamond+. */
export function rankFilterForCollectedPlayers(emeraldPlayersFetched: number): "DIAMOND+" | "EMERALD+" {
  return emeraldPlayersFetched > 0 ? "EMERALD+" : "DIAMOND+";
}

export interface MatchFetchStats {
  stop: "complete" | "time" | "rate" | "error";
  playersFetched: number;
  playersByTier: Record<RankTier, number>;
  requests: number;
  seenMatchIds: Record<ServerId, string[]>;
}

function emptyTierCounts(): Record<RankTier, number> {
  return { CHALLENGER: 0, GRANDMASTER: 0, MASTER: 0, DIAMOND: 0, EMERALD: 0 };
}

function safeErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message : "未知錯誤";
  return message.replace(/RGAPI[-_A-Za-z0-9]+/gi, "[redacted]").slice(0, 300);
}

/** Walks planSampleOrder. Stops on the time budget or a persistent rate limit and keeps earlier matches. */
export async function fetchRecentMatches(
  client: RiotClient,
  order: readonly SampledPlayer[],
  matchesPerPlayer: number,
  hooks: {
    shouldContinue: () => boolean;
    onMatch: (player: SampledPlayer, match: { metadata?: { match_id?: string }; info?: MatchInfo }, matchId: string) => void;
  },
  initialSeen?: Partial<Record<ServerId, readonly string[]>>,
): Promise<MatchFetchStats> {
  const seen: Record<ServerId, Set<string>> = {
    TW2: new Set(initialSeen?.TW2 ?? []),
    KR: new Set(initialSeen?.KR ?? []),
    NA1: new Set(initialSeen?.NA1 ?? []),
  };
  const playersByTier = emptyTierCounts();
  let playersFetched = 0;
  let matchesFetched = 0;
  let requests = 0;
  const counted: RiotClient = {
    async getJson<T>(url: string): Promise<T> {
      requests += 1;
      return client.getJson<T>(url);
    },
  };
  const finish = (stop: MatchFetchStats["stop"]): MatchFetchStats => ({
    stop,
    playersFetched,
    playersByTier,
    requests,
    seenMatchIds: {
      TW2: [...seen.TW2],
      KR: [...seen.KR],
      NA1: [...seen.NA1],
    },
  });

  for (const player of order) {
    if (!hooks.shouldContinue()) return finish("time");
    let ids: string[];
    try {
      ids = await recentMatchIds(counted, player.server, player.puuid, matchesPerPlayer);
    } catch (error) {
      if (error instanceof RiotRateLimitError) return finish("rate");
      if (playersFetched === 0) throw error;
      console.error(`抓取中斷，保留已收集的對局：${safeErrorText(error)}`);
      return finish("error");
    }
    try {
      for (const matchId of ids) {
        if (seen[player.server].has(matchId)) continue;
        if (!hooks.shouldContinue()) return finish("time");
        const match = await counted.getJson<{ info?: MatchInfo }>(
          `https://${PLATFORMS[player.server].regional}/tft/match/v1/matches/${matchId}`,
        );
        hooks.onMatch(player, match, matchId);
        seen[player.server].add(matchId);
        matchesFetched += 1;
      }
    } catch (error) {
      if (error instanceof RiotRateLimitError) return finish("rate");
      if (error instanceof RiotAuthError && playersFetched === 0 && matchesFetched === 0) throw error;
      console.error(`抓取中斷，保留已收集的對局：${safeErrorText(error)}`);
      return finish("error");
    }
    playersFetched += 1;
    playersByTier[player.tier] += 1;
  }
  return finish("complete");
}

export async function recentMatchIds(
  client: RiotClient,
  server: ServerId,
  puuid: string,
  count: number,
): Promise<string[]> {
  const host = PLATFORMS[server].regional;
  return client.getJson<string[]>(
    `https://${host}/tft/match/v1/matches/by-puuid/${encodeURIComponent(puuid)}/ids?count=${count}`,
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** GitHub-hosted runners kill the job at 6 hours. Hourly collection uses a shorter workflow timeout. */
export const GITHUB_ACTIONS_JOB_LIMIT_MS = 6 * 60 * 60 * 1000;
/** Hourly workflow timeout. Leaves a few minutes after the fetch budget to write and commit. */
export const HOURLY_JOB_LIMIT_MS = 55 * 60 * 1000;
/**
 * Stop fetching this long after generate starts.
 * Checkout and npm ci already used part of the hour, and the next step still has to write and commit.
 */
export const DEFAULT_RUN_BUDGET_MS = 48 * 60 * 1000;
/** League listing stops here so match downloads still have most of the hour. */
export const DEFAULT_LISTING_BUDGET_MS = 10 * 60 * 1000;

const runBudgetMs = positiveEnv("HADES_TIME_BUDGET_MS", DEFAULT_RUN_BUDGET_MS);
const listingBudgetMs = Math.min(positiveEnv("HADES_LISTING_BUDGET_MS", DEFAULT_LISTING_BUDGET_MS), runBudgetMs);

export const UPDATE_LIMITS = {
  /** Unset means no player cap. Set HADES_MAX_PLAYERS only to force a smaller local run. */
  maxPlayers: resolveMaxPlayers(process.env.HADES_MAX_PLAYERS),
  /**
   * Hourly accumulation lists every Emerald+ player. Stratified quotas stay available
   * for local experiments, but the scheduled collector does not cap the ladder.
   */
  tierQuotas: undefined as ReturnType<typeof parseTierQuotas>,
  matchesPerPlayer: positiveEnv("HADES_MATCHES_PER_PLAYER", 8),
  runBudgetMs,
  listingBudgetMs,
};

/** Blank or non-positive means unlimited. There is no default player cap. */
export function resolveMaxPlayers(raw: string | undefined): number | undefined {
  if (raw == null || raw.trim() === "") return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.floor(parsed);
}

function positiveEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name] ?? "");
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}
