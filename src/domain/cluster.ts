export interface ClusterUnit {
  id: string;
  cost: number;
  stars: number;
  itemCount: number;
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
export function pickCarry(units: ClusterUnit[]): ClusterUnit {
  if (units.length === 0) {
    throw new Error("無法聚類：棋盤沒有單位");
  }
  return [...units].sort((a, b) => {
    if (b.itemCount !== a.itemCount) return b.itemCount - a.itemCount;
    if (b.cost !== a.cost) return b.cost - a.cost;
    if (b.stars !== a.stars) return b.stars - a.stars;
    return a.id.localeCompare(b.id);
  })[0]!;
}

export function clusterBoard(input: ClusterInput): ClusterResult {
  const carry = pickCarry(input.units);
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
  const bands = traits
    .filter((trait) => !trait.unique && trait.kind === "band" && owns.has(trait.id))
    .sort(byDepth);
  if (bands[0]) return bands[0].id;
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
