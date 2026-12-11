export type ServerId = "TW2" | "KR" | "NA1";

export interface ServerStats {
  games: number;
  wins: number;
  top4: number;
  placementSum: number;
  uniquePlayers: number;
}

export interface PatchWindow {
  label: string;
  setId: string;
  setName: string;
  /** Riot `game_version`. A b-patch often keeps this string unchanged. */
  gameVersion: string;
  gameVersionUnchanged: boolean;
  /** Matches strictly before this instant belong to the previous window. */
  balanceCutoff: string;
  windowStart: string;
  windowEnd: string | null;
  note: string;
}

export interface DatasetMeta {
  isSample: boolean;
  disclaimer: string;
  generatedAt: string;
  source: "sample" | "riot";
  rankFilter: "DIAMOND+" | "EMERALD+";
  servers: ServerId[];
  observedGames: Record<ServerId, number>;
  patch: PatchWindow;
  scoring: {
    formula: string;
    shrinkPriorGames: number;
    minGamesDefault: number;
    serverMinGames: number;
    serverGap: number;
    stealMaxPickRate: number;
    stealMinGames: number;
    stealAboveSd: number;
  };
}

export type AugmentCategory = "經濟" | "裝備" | "戰力" | "未分類";

export type CompTrend = "up" | "down" | "new" | "steady";

export interface AugmentEntry {
  name: string;
  category: AugmentCategory;
  /** Share of this comp's sample in which the augment appeared. */
  rate: number;
  /** Official Data Dragon augment icon, when this sample name matches one. */
  icon: string | null;
}

export type ItemRole = "主C" | "主坦" | "副C";

/** One finished item set on one unit. Win rate is wins/games for that exact set. */
export interface ItemSet {
  role: ItemRole;
  unitId: string;
  items: { name: string; icon: string }[];
  games: number;
  wins: number;
}

export interface BoardUnit {
  id: string;
  name: string;
  cost: number;
  stars: number;
  items: string[];
  icon: string | null;
  /** Recommended hex. Null when this unit is not placed on the formation. */
  row: number | null;
  col: number | null;
}

export interface TraitLine {
  id: string;
  name: string;
  count: number;
  /** "stars" is for traits such as K/DA that scale with total star level. */
  countMode: "units" | "stars";
  breakpoints: number[];
  unique: boolean;
}

export interface TransitionBoard {
  stage: "前期" | "中期" | "後期";
  level: string;
  note: string;
  units: BoardUnit[];
}

export interface CompRecord {
  id: string;
  name: string;
  clusterKey: string;
  /** Optional score movement compared against the previous dataset snapshot. */
  trend?: CompTrend;
  carry: { id: string; name: string; icon: string | null };
  signature: {
    type: "trait" | "augment";
    id: string;
    name: string;
    exclusive: boolean;
    blurb: string;
    /** Official trait hex or augment icon from Data Dragon. */
    icon: string;
  };
  servers: Record<ServerId, ServerStats>;
  board: BoardUnit[];
  traits: TraitLine[];
  carryItems: { name: string; rate: number }[];
  /**
   * Recommended finished item sets. A set win rate is the champion rate of
   * games in this comp where that unit ended with exactly these items.
   * Sample values are illustrative until match data fills them.
   */
  itemSets: ItemSet[];
  augments: {
    pattern: string;
    entries: AugmentEntry[];
  };
  transitions: TransitionBoard[];
  /** Hand-written stance note. When set, the board coordinates are kept as stored. */
  positioningNote?: string;
  /** Recommendation, not a match-timeline statistic. */
  commitNote: string;
  /** Secondary carry clusters merged into this primary comp at view time. */
  mergedVariants?: MergedVariant[];
}

export interface MergedVariant {
  id: string;
  name: string;
  carryId: string;
  carryName: string;
  games: number;
}

export interface Dataset {
  meta: DatasetMeta;
  comps: CompRecord[];
}
