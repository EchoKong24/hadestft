export type DataSection =
  | "champions"
  | "collab"
  | "items"
  | "traits"
  | "augments"
  | "augment-rewards"
  | "trait-rewards"
  | "true-damage"
  | "odds";

export const DATA_SECTIONS: { id: DataSection; label: string }[] = [
  { id: "champions", label: "角色" },
  { id: "collab", label: "合作" },
  { id: "items", label: "裝備" },
  { id: "traits", label: "羈絆" },
  { id: "augments", label: "符文" },
  { id: "augment-rewards", label: "符文獎勵表" },
  { id: "trait-rewards", label: "羈絆獎勵" },
  { id: "true-damage", label: "真實傷害獎勵表" },
  { id: "odds", label: "機率與刷牌" },
];

export function isDataSection(value: string | null): value is DataSection {
  return DATA_SECTIONS.some((section) => section.id === value);
}

export interface ReferenceChampion {
  id: string;
  name: string;
  cost: number;
  icon: string;
  traits: string[];
  unlock?: string;
  unlockLevel?: number | null;
}

export interface ReferenceItem {
  id: string;
  name: string;
  icon: string;
  recipe: string[];
  recipeNote?: string;
  stats?: string[];
  effect: string | null;
  category?: string;
}

export interface TraitBreakpoint {
  level: string;
  effect: string;
}

export interface ReferenceTrait {
  id: string;
  name: string;
  icon: string;
  breakpoints: TraitBreakpoint[] | null;
  effect: string | null;
}

export interface ReferenceAugment {
  id: string;
  name: string;
  icon: string;
  tier: string | null;
  tags?: string;
  rounds?: string;
  description: string;
}

export interface RewardGroup {
  heading: string;
  columns: string[];
  rows: string[][];
}

export interface RewardList {
  heading: string;
  items: string[];
}

export interface RewardSection {
  id: string;
  title: string;
  note: string;
  groups: RewardGroup[];
  lists: RewardList[];
}

export interface RewardTable {
  available: boolean;
  note: string;
  columns: string[];
  rows: string[][];
  sections?: RewardSection[];
}

export interface ReferenceData {
  source: {
    patch: string;
    locale: string;
    champions: string;
    traits: string;
    items: string;
    augments: string;
    datatft?: {
      version: string;
      updated: string;
      note: string;
    };
  };
  champions: ReferenceChampion[];
  items: ReferenceItem[];
  traits: ReferenceTrait[];
  augments: ReferenceAugment[];
  augmentRewards: RewardTable;
  traitRewards?: RewardTable;
  trueDamageRewards: RewardTable & {
    currency?: string;
    traitId: string;
    traitName: string;
    traitIcon: string;
  };
}
