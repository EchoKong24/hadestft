import type { AugmentCategory, ServerId, ServerStats } from "./types";

/** Scored and shown servers. KR is no longer collected and must not move the score. */
export const SERVERS: ServerId[] = ["TW2", "NA1"];

/** Games of a fictional average comp mixed into a small sample. */
export const SHRINK_PRIOR_GAMES = 24;

export const FILTERS = [
  { id: "all", label: "全部", minGames: 20, shrink: true, hint: "至少 20 場" },
  { id: "loose", label: "寬鬆", minGames: 50, shrink: false, hint: "至少 50 場" },
  { id: "steady", label: "穩陣", minGames: 100, shrink: false, hint: "至少 100 場" },
  { id: "strict", label: "嚴格", minGames: 300, shrink: false, hint: "至少 300 場" },
] as const;

export type FilterId = (typeof FILTERS)[number]["id"];

export const SERVER_CALLOUT_MIN_GAMES = 80;
export const SERVER_CALLOUT_GAP = 0.08;
export const STEAL_MAX_PICK_RATE = 0.01;
export const STEAL_MIN_GAMES = 50;
export const STEAL_ABOVE_SD = 0.45;
export const LOW_SAMPLE_BELOW = 50;
export const WEAK_AVG_PLACEMENT = 5.2;
export const WEAK_TOP4_BELOW = 0.35;

/** Comps significantly underperforming in the current patch are hidden from the Home tier list. */
export function isWeakComp(avgPlacement: number, top4Rate: number): boolean {
  return avgPlacement > WEAK_AVG_PLACEMENT || top4Rate < WEAK_TOP4_BELOW;
}

/** Cumulative rank cutoffs. Index 0 is the strongest comp. */
export const TIER_CUTS = { S: 0.18, A: 0.45, B: 0.78 } as const;

export type Tier = "S" | "A" | "B" | "C";

export const FORMULA_TEXT =
  "綜合分 = 0.6 × 前四率 + 0.4 × (3 × 冠軍率)。台服與美服先各自計比率，再等權平均。沒有對局的伺服器不計入。";

/**
 * Rates are fractions from 0 to 1. The returned score is on a 0–100 scale
 * so it can be read next to a percentage, but it is not itself a rate:
 * a very high win rate can push it above 100 because of the 3× term.
 */
export function compositeScore(top4Rate: number, winRate: number): number {
  return Math.min(100, 100 * (0.6 * top4Rate + 0.4 * (3 * winRate)));
}

export function serverWinRate(stats: ServerStats): number {
  return stats.games === 0 ? 0 : stats.wins / stats.games;
}

export function serverTop4Rate(stats: ServerStats): number {
  return stats.games === 0 ? 0 : stats.top4 / stats.games;
}

export function serverAvgPlacement(stats: ServerStats): number {
  return stats.games === 0 ? 0 : stats.placementSum / stats.games;
}

export function equalWeight(
  servers: Record<ServerId, ServerStats>,
  read: (stats: ServerStats) => number,
): number {
  const rates: number[] = [];
  for (const id of SERVERS) {
    const stats = servers[id];
    if (stats && stats.games > 0) rates.push(read(stats));
  }
  if (rates.length === 0) return 0;
  return rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
}

export function totalGames(servers: Record<ServerId, ServerStats>): number {
  return SERVERS.reduce((sum, id) => sum + (servers[id]?.games ?? 0), 0);
}

export function totalPlayers(servers: Record<ServerId, ServerStats>): number {
  return SERVERS.reduce((sum, id) => sum + (servers[id]?.uniquePlayers ?? 0), 0);
}

/** Equal-weight mean of per-server pick rates. Not weighted by server size. */
export function pickRate(
  servers: Record<ServerId, ServerStats>,
  observed: Record<ServerId, number>,
): number {
  const rates: number[] = [];
  for (const id of SERVERS) {
    const seen = observed[id] ?? 0;
    if (seen <= 0) continue;
    rates.push((servers[id]?.games ?? 0) / seen);
  }
  if (rates.length === 0) return 0;
  return rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
}

export function shrinkScore(
  raw: number,
  games: number,
  meanScore: number,
  prior = SHRINK_PRIOR_GAMES,
): number {
  return (games * raw + prior * meanScore) / (games + prior);
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function stdev(values: number[]): number {
  if (values.length < 2) return 0;
  const center = mean(values);
  const variance =
    values.reduce((sum, value) => sum + (value - center) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function tierForRank(index: number, count: number): Tier {
  if (count <= 0) return "C";
  const position = index / count;
  if (position < TIER_CUTS.S) return "S";
  if (position < TIER_CUTS.A) return "A";
  if (position < TIER_CUTS.B) return "B";
  return "C";
}

export interface Callout {
  server: ServerId;
  against: ServerId;
  gap: number;
}

export interface CalloutReport {
  /** Largest gap where both servers clear the sample floor. */
  labeled: Callout | null;
  /** Largest gap that failed the sample floor. Shown on the detail page only. */
  suppressed: (Callout & { smallerSample: number }) | null;
}

export function serverCallouts(servers: Record<ServerId, ServerStats>): CalloutReport {
  let labeled: Callout | null = null;
  let suppressed: CalloutReport["suppressed"] = null;
  for (const left of SERVERS) {
    for (const right of SERVERS) {
      if (left === right) continue;
      const a = servers[left];
      const b = servers[right];
      if (!a || !b || a.games === 0 || b.games === 0) continue;
      const gap = serverTop4Rate(a) - serverTop4Rate(b);
      if (gap <= SERVER_CALLOUT_GAP) continue;
      const row: Callout = { server: left, against: right, gap };
      const enough =
        a.games >= SERVER_CALLOUT_MIN_GAMES && b.games >= SERVER_CALLOUT_MIN_GAMES;
      if (enough) {
        if (!labeled || gap > labeled.gap) labeled = row;
      } else {
        const smallerSample = Math.min(a.games, b.games);
        if (!suppressed || gap > suppressed.gap) {
          suppressed = { ...row, smallerSample };
        }
      }
    }
  }
  return { labeled, suppressed };
}

export function filterById(id: FilterId) {
  return FILTERS.find((filter) => filter.id === id) ?? FILTERS[0];
}

export function isFilterId(value: string | null): value is FilterId {
  return FILTERS.some((filter) => filter.id === value);
}

export function patternFrom(categories: AugmentCategory[]): string {
  const seen: AugmentCategory[] = [];
  for (const category of categories) {
    if (!seen.includes(category)) seen.push(category);
  }
  return seen
    .map((category) => `${categories.filter((item) => item === category).length} ${category}`)
    .join(" ");
}
