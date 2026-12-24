export interface ClusterUnit {
  id: string;
  cost: number;
  stars: number;
  itemCount: number;
  /** Weighted carry-item score (offensive items > tank/utility/thief's gloves/emblems). */
  carryScore?: number;
  traitIds: string[];
}

export interface ClusterTrait {
  id: string;
  kind: "band" | "class" | "unique";
  unique: boolean;
  /** How many breakpoints this board has reached. Higher means a deeper trait. */
  tier: number;
  unitCount: number;
}

export interface ClusterAugment {
  id: string;
  exclusiveTo?: string;
}

export interface ClusterInput {
  units: ClusterUnit[];
  traitsActive: ClusterTrait[];
  augments: ClusterAugment[];
}

export interface ClusterSignature {
  type: "trait" | "augment";
  id: string;
}

export interface ClusterResult {
  key: string;
  carryId: string;
  signature: ClusterSignature;
}

/**
 * Carry: most completed items, then higher cost, then higher stars.
 * Signature: a champion-exclusive augment on that carry wins, because the
 * line does not exist without it. Otherwise the deepest active band trait
 * the carry actually belongs to. Unique traits are only a fallback.
 * The key ignores flex units so two boards with the same carry and the same
 * necessary trait or augment stay one comp.
 */
const TANK_UTILITY_RE =
  /(warmog|bramble|dragonclaw|dragonsclaw|gargoyle|sunfire|steadfast|protector|vow|redemption|evenshroud|ionicspark|crownguard|adaptivehelm|spiritvisage|frozenheart|locket|zeke|chalice|shroud|zephyr|banshee|randuin|aegis|eternalwinter|animavisage|hullcrusher|mogul|unendingdespair|狂徒|棘刺|龍之爪|石像鬼|日炎|堅定之心|保衛者|薄暮|離子火花|皇冠守衛|贖罪|適性|振奮)/i;

const GLOVES_RE = /(thiefsgloves|rascalsgloves|blacksmithsgloves|竊賊手套)/i;
const EMBLEM_RE = /(emblem|spatula|fryingpan|徽章|紋章)/i;

/**
 * Scores an equipped item by how strongly it indicates a primary damage carry:
 * offensive carry items (2.0) >> emblems (0.5) > thief's gloves (0.4) > pure tank/support (0.35).
 */
export function scoreItemForCarry(itemName: string): number {
  const clean = itemName.replace(/[^a-zA-Z0-9一-鿿]/g, "");
  if (!clean) return 0;
  if (GLOVES_RE.test(clean)) return 0.4;
  if (EMBLEM_RE.test(clean)) return 0.5;
  if (TANK_UTILITY_RE.test(clean)) return 0.35;
  return 2.0;
}

export function pickCarry(units: ClusterUnit[]): ClusterUnit {
  if (units.length === 0) {
    throw new Error("無法聚類：棋盤沒有單位");
  }
  return [...units].sort((a, b) => {
    const scoreA = a.carryScore ?? a.itemCount;
    const scoreB = b.carryScore ?? b.itemCount;
    if (Math.abs(scoreB - scoreA) > 1e-6) return scoreB - scoreA;
    if (b.itemCount !== a.itemCount) return b.itemCount - a.itemCount;
    if (b.stars !== a.stars) return b.stars - a.stars;
    if (b.cost !== a.cost) return b.cost - a.cost;
    return a.id.localeCompare(b.id);
  })[0]!;
}

export function clusterBoard(input: ClusterInput): ClusterResult {
  let carry = pickCarry(input.units);
  if (carry.id === "DA_BaronNashor19") {
    const malzahar = input.units.find((unit) => unit.id === "DA_Malzahar19");
    if (malzahar) carry = malzahar;
  }
  const exclusive = input.augments.find((augment) => augment.exclusiveTo === carry.id);
  const signature: ClusterSignature = exclusive
    ? { type: "augment", id: exclusive.id }
    : { type: "trait", id: signatureTrait(carry, input.traitsActive) };
  return {
    carryId: carry.id,
    signature,
    key: `${carry.id}|${signature.type}:${signature.id}`,
  };
}

function signatureTrait(carry: ClusterUnit, traits: ClusterTrait[]): string {
  const owns = new Set(carry.traitIds);
  const ownedBands = traits
    .filter((trait) => !trait.unique && trait.kind === "band" && owns.has(trait.id))
    .sort(byDepth);
  if (ownedBands[0]) return ownedBands[0].id;

  const ownedShared = traits
    .filter((trait) => !trait.unique && owns.has(trait.id))
    .sort(byDepth);
  if (ownedShared[0]) return ownedShared[0].id;

  if (carry.id === "DA_BaronNashor19") {
    const boardShared = traits.filter((trait) => !trait.unique).sort(byDepth);
    if (boardShared[0]) return boardShared[0].id;
  }

  const fallback = traits.filter((trait) => owns.has(trait.id)).sort(byDepth);
  if (!fallback[0]) {
    throw new Error(`無法聚類：${carry.id} 沒有可作為標記的羈絆`);
  }
  return fallback[0].id;
}

function byDepth(a: ClusterTrait, b: ClusterTrait): number {
  if (Number(a.unique) !== Number(b.unique)) return Number(a.unique) - Number(b.unique);
  if (b.tier !== a.tier) return b.tier - a.tier;
  if (b.unitCount !== a.unitCount) return b.unitCount - a.unitCount;
  return a.id.localeCompare(b.id);
}
