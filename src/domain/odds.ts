export interface ShopOddsRow {
  level: number;
  odds: [number, number, number, number, number]; // Cost 1..5 in %
  note?: string;
}

export interface PoolSizeRow {
  cost: 1 | 2 | 3 | 4 | 5 | 7;
  bagSize: number;
  uniqueChampions: number;
  totalInPool: number;
}

export interface LevelXpRow {
  from: number;
  to: number;
  xp: number;
}

// Verified Set 19 (Prismatic Tour, Patch 19.1 / 19.1b) tables
export const SET19_SHOP_ODDS: ShopOddsRow[] = [
  { level: 1, odds: [100, 0, 0, 0, 0] },
  { level: 2, odds: [100, 0, 0, 0, 0] },
  { level: 3, odds: [75, 25, 0, 0, 0] },
  { level: 4, odds: [55, 30, 15, 0, 0] },
  { level: 5, odds: [45, 33, 20, 2, 0] },
  { level: 6, odds: [30, 40, 25, 5, 0] },
  { level: 7, odds: [16, 30, 43, 10, 1] },
  { level: 8, odds: [15, 20, 32, 30, 3] },
  { level: 9, odds: [10, 17, 25, 33, 15] },
  { level: 10, odds: [5, 10, 20, 40, 25] },
  { level: 11, odds: [1, 2, 12, 50, 35], note: "古風卷軸 Lv.11" },
];

export const SET19_POOL_SIZES: PoolSizeRow[] = [
  { cost: 1, bagSize: 30, uniqueChampions: 15, totalInPool: 450 },
  { cost: 2, bagSize: 25, uniqueChampions: 18, totalInPool: 450 },
  { cost: 3, bagSize: 18, uniqueChampions: 16, totalInPool: 288 },
  { cost: 4, bagSize: 10, uniqueChampions: 22, totalInPool: 220 },
  { cost: 5, bagSize: 9, uniqueChampions: 19, totalInPool: 171 },
  { cost: 7, bagSize: 9, uniqueChampions: 4, totalInPool: 36 },
];

export const SET19_LEVEL_XP: LevelXpRow[] = [
  { from: 1, to: 2, xp: 2 },
  { from: 2, to: 3, xp: 2 },
  { from: 3, to: 4, xp: 6 },
  { from: 4, to: 5, xp: 10 },
  { from: 5, to: 6, xp: 20 },
  { from: 6, to: 7, xp: 36 },
  { from: 7, to: 8, xp: 60 },
  { from: 8, to: 9, xp: 68 },
  { from: 9, to: 10, xp: 68 },
];

export interface RollCalcInput {
  level: number;
  cost: 1 | 2 | 3 | 4 | 5;
  copiesNeeded: number;
  gold: number;
  copiesTaken: number;
  sameCostTaken?: number;
}

export interface RollCalcResult {
  rolls: number;
  slots: number;
  singleSlotChance: number;
  hitAtLeastTarget: number;
  expectedCopies: number;
  expectedGoldPerCopy: number | null;
}

/**
 * Exact DP probability of hitting >= copiesNeeded copies of a target champion
 * across floor(gold / 2) shop refreshes (5 slots per refresh), accounting for
 * remaining copies of the target unit shrinking as you buy them.
 */
export function rollHitProbability(input: RollCalcInput): RollCalcResult {
  const levelRow = SET19_SHOP_ODDS.find((r) => r.level === input.level) ?? SET19_SHOP_ODDS[7]!;
  const poolRow = SET19_POOL_SIZES.find((r) => r.cost === input.cost) ?? SET19_POOL_SIZES[3]!;
  const tierProb = (levelRow.odds[input.cost - 1] ?? 0) / 100;

  const rolls = Math.max(0, Math.floor(input.gold / 2));
  const slots = rolls * 5;
  const target = Math.max(1, Math.min(9, Math.floor(input.copiesNeeded)));
  const taken = Math.max(0, Math.min(poolRow.bagSize, Math.floor(input.copiesTaken)));
  const otherTaken = Math.max(0, Math.min(poolRow.totalInPool - poolRow.bagSize, Math.floor(input.sameCostTaken ?? 0)));

  const startRem = poolRow.bagSize - taken;
  const startPool = Math.max(1, poolRow.totalInPool - taken - otherTaken);
  const singleSlotChance = tierProb * (startRem / startPool);

  if (target <= 0) {
    return { rolls, slots, singleSlotChance, hitAtLeastTarget: 1, expectedCopies: 0, expectedGoldPerCopy: 0 };
  }
  if (slots === 0 || tierProb <= 0 || startRem <= 0) {
    return { rolls, slots, singleSlotChance, hitAtLeastTarget: 0, expectedCopies: 0, expectedGoldPerCopy: null };
  }

  // dp[k] = probability of having found exactly k copies (with dp[target] absorbing >= target)
  let dp = new Float64Array(target + 1);
  dp[0] = 1;

  for (let s = 0; s < slots; s++) {
    const next = new Float64Array(target + 1);
    next[target] = dp[target]!;
    for (let k = 0; k < target; k++) {
      const probHere = dp[k]!;
      if (probHere === 0) continue;
      const rem = Math.max(0, startRem - k);
      const pool = Math.max(1, startPool - k);
      const pHit = Math.min(1, tierProb * (rem / pool));
      next[k] = (next[k] ?? 0) + probHere * (1 - pHit);
      next[k + 1] = (next[k + 1] ?? 0) + probHere * pHit;
    }
    dp = next;
  }

  const hitAtLeastTarget = Math.min(1, Math.max(0, dp[target]!));
  const expectedCopies = singleSlotChance * slots;
  const expectedGoldPerCopy = singleSlotChance > 0 ? 2 / (singleSlotChance * 5) : null;

  return {
    rolls,
    slots,
    singleSlotChance,
    hitAtLeastTarget,
    expectedCopies,
    expectedGoldPerCopy,
  };
}
