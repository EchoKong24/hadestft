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
  return {
    async getJson<T>(url: string): Promise<T> {
      const host = new URL(url).host;
      let attempt = 0;
      while (true) {
        if (minIntervalMs > 0) {
          const prev = lastByHost.get(host) ?? 0;
          const wait = prev + minIntervalMs - Date.now();
          if (wait > 0) await delay(wait);
          lastByHost.set(host, Date.now());
        }
        const response = await fetchImpl(url, {
          headers: { "X-Riot-Token": apiKey },
        });
        if (response.status === 401 || response.status === 403) throw new RiotAuthError();
        if (response.status === 429 && attempt < 6) {
          const retryAfter = Number(response.headers.get("Retry-After") ?? "2");
          await delay((Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 2) * 1000);
          attempt += 1;
          continue;
        }
        if (!response.ok) {
          throw new Error(`Riot API ${response.status} ${url.split("?")[0]}`);
        }
        return (await response.json()) as T;
      }
    },
  };
}

export async function listDiamondPlusPuuids(
  client: RiotClient,
  server: ServerId,
  maxPlayers: number,
): Promise<string[]> {
  const host = PLATFORMS[server].platform;
  const puuids: string[] = [];
  const seen = new Set<string>();
  const push = (entries: { puuid?: string }[]) => {
    for (const entry of entries) {
      if (!entry.puuid || seen.has(entry.puuid)) continue;
      seen.add(entry.puuid);
      puuids.push(entry.puuid);
      if (puuids.length >= maxPlayers) return;
    }
  };
  for (const league of ["challenger", "grandmaster", "master"]) {
    if (puuids.length >= maxPlayers) break;
    const body = await client.getJson<{ entries?: { puuid?: string }[] }>(
      `https://${host}/tft/league/v1/${league}`,
    );
    push(body.entries ?? []);
  }
  for (const tier of ["DIAMOND", "EMERALD"] as const) {
    if (puuids.length >= maxPlayers) break;
    for (const division of ["I", "II", "III", "IV"]) {
      if (puuids.length >= maxPlayers) break;
      for (let page = 1; page <= 4 && puuids.length < maxPlayers; page += 1) {
        const entries = await client.getJson<{ puuid?: string }[]>(
          `https://${host}/tft/league/v1/entries/${tier}/${division}?page=${page}`,
        );
        if (entries.length === 0) break;
        push(entries);
      }
    }
  }
  return puuids.slice(0, maxPlayers);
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

export const UPDATE_LIMITS = {
  maxPlayers: positiveEnv("HADES_MAX_PLAYERS", 40),
  matchesPerPlayer: positiveEnv("HADES_MATCHES_PER_PLAYER", 8),
};

function positiveEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name] ?? "");
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}
