import {
  FILTERS,
  STEAL_ABOVE_SD,
  STEAL_MAX_PICK_RATE,
  STEAL_MIN_GAMES,
  LOW_SAMPLE_BELOW,
  compositeScore,
  equalWeight,
  filterById,
  isWeakComp,
  mean,
  pickRate,
  serverAvgPlacement,
  serverCallouts,
  serverTop4Rate,
  serverWinRate,
  shrinkScore,
  stdev,
  tierForRank,
  totalGames,
  totalPlayers,
  type FilterId,
  type Tier,
  type CalloutReport,
} from "./score";
import type { CompRecord, Dataset } from "./types";

export interface ViewComp {
  comp: CompRecord;
  games: number;
  uniquePlayers: number;
  winRate: number;
  top4Rate: number;
  avgPlacement: number;
  pickRate: number;
  rawScore: number;
  score: number;
  lowSample: boolean;
  weakHidden?: boolean;
  callout: CalloutReport;
  tier: Tier;
}

export interface CompView {
  filter: (typeof FILTERS)[number];
  ranked: ViewComp[];
  weakHidden: ViewComp[];
  tiers: Record<Tier, ViewComp[]>;
  steal: ViewComp[];
  meanRaw: number;
}

export function buildView(dataset: Dataset, filterId: FilterId): CompView {
  const filter = filterById(filterId);
  const measured = dataset.comps.map((comp) => measure(comp, dataset));
  const enoughGames = measured.filter((comp) => comp.games >= filter.minGames);
  const eligible = enoughGames.filter((comp) => !isWeakComp(comp.avgPlacement, comp.top4Rate));
  const meanRaw = mean(eligible.map((comp) => comp.rawScore));
  const ranked = eligible
    .map((comp) => ({
      ...comp,
      score: filter.shrink ? shrinkScore(comp.rawScore, comp.games, meanRaw) : comp.rawScore,
      lowSample: comp.games < LOW_SAMPLE_BELOW,
    }))
    .sort((a, b) => b.score - a.score || a.comp.id.localeCompare(b.comp.id))
    .map((comp, index, list) => ({ ...comp, tier: tierForRank(index, list.length) }));

  const weakHidden: ViewComp[] = enoughGames
    .filter((comp) => isWeakComp(comp.avgPlacement, comp.top4Rate))
    .map((comp) => ({
      ...comp,
      score: filter.shrink ? shrinkScore(comp.rawScore, comp.games, meanRaw) : comp.rawScore,
      lowSample: comp.games < LOW_SAMPLE_BELOW,
      weakHidden: true,
      tier: "C" as Tier,
    }))
    .sort((a, b) => b.score - a.score || a.comp.id.localeCompare(b.comp.id));

  const tiers: Record<Tier, ViewComp[]> = { S: [], A: [], B: [], C: [] };
  for (const comp of ranked) tiers[comp.tier].push(comp);

  const rawScores = eligible.map((comp) => comp.rawScore);
  const top4Rates = eligible.map((comp) => comp.top4Rate);
  const scoreBar = mean(rawScores) + STEAL_ABOVE_SD * stdev(rawScores);
  const top4Bar = mean(top4Rates) + STEAL_ABOVE_SD * stdev(top4Rates);
  const steal = ranked.filter(
    (comp) =>
      comp.games >= STEAL_MIN_GAMES &&
      comp.pickRate < STEAL_MAX_PICK_RATE &&
      (comp.rawScore >= scoreBar || comp.top4Rate >= top4Bar),
  );

  return { filter, ranked, weakHidden, tiers, steal, meanRaw };
}

export function measure(
  comp: CompRecord,
  dataset: Dataset,
): Omit<ViewComp, "score" | "tier" | "lowSample"> & { lowSample: boolean } {
  const winRate = equalWeight(comp.servers, serverWinRate);
  const top4Rate = equalWeight(comp.servers, serverTop4Rate);
  return {
    comp,
    games: totalGames(comp.servers),
    uniquePlayers: totalPlayers(comp.servers),
    winRate,
    top4Rate,
    avgPlacement: equalWeight(comp.servers, serverAvgPlacement),
    pickRate: pickRate(comp.servers, dataset.meta.observedGames),
    rawScore: compositeScore(top4Rate, winRate),
    lowSample: false,
    callout: serverCallouts(comp.servers),
  };
}

export function rawTier(dataset: Dataset, compId: string, filterId: FilterId): Tier | null {
  const filter = filterById(filterId);
  const eligible = dataset.comps
    .map((comp) => measure(comp, dataset))
    .filter((comp) => comp.games >= filter.minGames)
    .sort((a, b) => b.rawScore - a.rawScore || a.comp.id.localeCompare(b.comp.id));
  const index = eligible.findIndex((comp) => comp.comp.id === compId);
  if (index < 0) return null;
  return tierForRank(index, eligible.length);
}
