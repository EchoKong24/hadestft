import type { BoardUnit, CompRecord, ItemSet } from "./types";

/** Riot item ids and unofficial nicknames that should display as the zh-TW catalog name. */
const ITEM_ALIASES: Record<string, string> = {
  藍霸符: "藍Buff",
  狂徒鎧甲: "好戰者鎧甲",
  石像鬼盤核: "石像鬼磐核",
  保衛者誓約: "保衛者之誓",
  夜色鋒刃: "夜色緣界",
};

export interface ItemLabel {
  name: string;
  icon: string | null;
}

export interface LabeledItem {
  id?: string;
  name?: string;
  icon?: string | null;
}

/** Strip DA_ / TFT_Item_ prefixes so InfinityEdge and DA_InfinityEdge share a key. */
export function normItemCode(raw: string): string {
  return raw
    .replace(/^(DA_|TFT\d*_Item_|TFT_Item_)/i, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
}

export function itemLabelMap(items: readonly LabeledItem[]): Map<string, ItemLabel> {
  const map = new Map<string, ItemLabel>();
  for (const item of items) {
    if (!item.id || !item.name) continue;
    const label: ItemLabel = { name: item.name, icon: item.icon ?? null };
    map.set(item.id, label);
    map.set(normItemCode(item.id), label);
    map.set(item.name, label);
  }
  return map;
}

export function resolveItem(raw: string, map: ReadonlyMap<string, ItemLabel>): ItemLabel {
  const direct = map.get(raw) ?? map.get(normItemCode(raw));
  if (direct) return direct;
  const alias = ITEM_ALIASES[raw];
  if (alias) {
    const via = map.get(alias) ?? map.get(normItemCode(alias));
    if (via) return via;
  }
  return { name: raw, icon: null };
}

export function localizeItem(raw: string, map: ReadonlyMap<string, ItemLabel>): string {
  return resolveItem(raw, map).name;
}

type Row = 0 | 1 | 3;

/** Front line. Row 0 is the enemy side of the 4-row board. */
const FRONT_TANKS = new Set([
  "伊莉絲", "凱能", "塔里克", "柯布柯", "歐拉夫", "莉莉亞", "賽特",
  "伊羅旖", "古拉格斯", "納瑟斯", "賈克斯", "雷尼克頓", "加里歐", "卡桑帝",
  "布郎姆", "斯溫", "泰貝爾", "艾克", "阿姆姆", "亞歷斯塔", "希瓦娜", "悟空",
  "札克", "瑟雷西", "約瑞科", "蓋倫", "雷歐娜", "努努和威朗普",
  "李星", "菲艾", "蒙多醫生", "銳兒", "魔鬥凱薩", "巴龍納什", "銳空", "安妮",
]);

export function isFrontTank(name: string): boolean {
  return FRONT_TANKS.has(name);
}

const MID_FIGHTERS = new Set([
  "卡特蓮娜", "慨影", "卡蜜兒", "姬亞娜", "伊芙琳", "布蕾爾", "維爾戈",
  "犽凝", "犽宿", "葛雷夫", "奈德麗", "派克", "關", "阿卡莉", "斯米奇",
]);

const ROW_ORDER: Record<Row, number[]> = {
  0: [3, 2, 4, 1, 5, 0, 6],
  1: [1, 5, 2, 4, 0, 6, 3],
  3: [0, 6, 2, 4, 1, 5, 3],
};

export function preferredRow(name: string, traitNames: readonly string[] = []): Row {
  if (FRONT_TANKS.has(name)) return 0;
  if (MID_FIGHTERS.has(name)) return 1;
  if (traitNames.some((trait) => trait === "重裝戰士" || trait === "保鑣" || trait === "主唱" || trait === "一怪樂團")) {
    return 0;
  }
  if (traitNames.some((trait) => trait === "殺戮者")) return 1;
  return 3;
}

function openRow(row: Row, used: Record<Row, number>): Row {
  if (used[row] < 7) return row;
  const alt: Row = row === 1 ? 0 : 1;
  return used[alt] < 7 ? alt : row;
}

/**
 * Place tanks on row 0 (front), fighters on row 1, and carries / backline on row 3.
 * Official match data has no hex coordinates, so this is a recommendation.
 */
export function layoutBoard<T extends { id: string; name: string }>(
  units: readonly T[],
  carryId: string,
  traitNamesFor: (unit: T) => readonly string[] = () => [],
): Array<T & { row: Row; col: number }> {
  const ordered = [...units].sort((a, b) => (a.id === carryId ? -1 : b.id === carryId ? 1 : 0));
  const used: Record<Row, number> = { 0: 0, 1: 0, 3: 0 };
  return ordered.map((unit) => {
    const row = openRow(preferredRow(unit.name, traitNamesFor(unit)), used);
    const col = ROW_ORDER[row][used[row]] ?? used[row] % 7;
    used[row] += 1;
    return { ...unit, row, col };
  });
}

export interface CuratedGuide {
  carryNames: readonly string[];
  signatureNames: readonly string[];
  positioningNote?: string;
  commitNote?: string;
  board?: BoardUnit[];
  transitions?: CompRecord["transitions"];
}

/** A guide applies only when both the carry and the signature line match. */
export function findCuratedGuide<T extends { carryNames: readonly string[]; signatureNames: readonly string[] }>(
  guides: readonly T[],
  carryName: string,
  signatureName: string,
): T | undefined {
  return guides.find(
    (guide) => guide.carryNames.includes(carryName) && guide.signatureNames.includes(signatureName),
  );
}

function localizeItemSet(set: ItemSet, map: ReadonlyMap<string, ItemLabel>): ItemSet {
  return {
    ...set,
    items: set.items.map((item) => {
      const label = resolveItem(item.name, map);
      return {
        name: label.name,
        icon: label.icon ?? item.icon,
      };
    }),
  };
}

export interface RecommendedRoleLoadout {
  role: "主C" | "主坦" | "副C";
  unitId: string;
  unitName: string;
  unitIcon: string | null;
  items: ItemLabel[];
}

/**
 * Derive 主C / 主坦 / 副C equipment recommendations from the displayed board
 * (and fallback carryItems) when exact 3-item set stats (itemSets) are absent.
 */
export function deriveRoleItemRecommendations(
  comp: CompRecord,
  map: ReadonlyMap<string, ItemLabel>,
): RecommendedRoleLoadout[] {
  const out: RecommendedRoleLoadout[] = [];
  const usedIds = new Set<string>();

  const carryUnit =
    comp.board.find((u) => u.id === comp.carry.id) ??
    comp.board.find((u) => u.name === comp.carry.name);
  const carryRawItems =
    carryUnit && carryUnit.items.length > 0
      ? carryUnit.items
      : comp.carryItems.slice(0, 3).map((item) => item.name);

  if (carryRawItems.length > 0) {
    const unitId = carryUnit?.id ?? comp.carry.id;
    usedIds.add(unitId);
    out.push({
      role: "主C",
      unitId,
      unitName: carryUnit?.name ?? comp.carry.name,
      unitIcon: carryUnit?.icon ?? comp.carry.icon,
      items: carryRawItems.slice(0, 3).map((raw) => resolveItem(raw, map)),
    });
  }

  const othersWithItems = comp.board
    .filter((u) => !usedIds.has(u.id) && u.items.length > 0)
    .sort((a, b) => b.items.length - a.items.length || b.cost - a.cost || a.name.localeCompare(b.name, "zh-Hant"));

  const tankUnit =
    othersWithItems.find((u) => isFrontTank(u.name)) ??
    othersWithItems.find((u) => u.row === 0);

  if (tankUnit) {
    usedIds.add(tankUnit.id);
    out.push({
      role: "主坦",
      unitId: tankUnit.id,
      unitName: tankUnit.name,
      unitIcon: tankUnit.icon,
      items: tankUnit.items.slice(0, 3).map((raw) => resolveItem(raw, map)),
    });
  }

  for (const subUnit of othersWithItems) {
    if (usedIds.has(subUnit.id)) continue;
    usedIds.add(subUnit.id);
    out.push({
      role: "副C",
      unitId: subUnit.id,
      unitName: subUnit.name,
      unitIcon: subUnit.icon,
      items: subUnit.items.slice(0, 3).map((raw) => resolveItem(raw, map)),
    });
    if (out.filter((r) => r.role === "副C").length >= 2) break;
  }

  return out;
}

/**
 * Show catalog names for DA_* item ids, and use a matching curated guide's
 * board when this comp has no hand-written positioning of its own.
 */
export function mergeDisplayedComp(
  base: CompRecord,
  guides: readonly CuratedGuide[],
  map: ReadonlyMap<string, ItemLabel>,
): CompRecord {
  const guide = findCuratedGuide(guides, base.carry.name, base.signature.name);
  const useCuratedBoard = !base.positioningNote && Boolean(guide?.board?.length);
  const source = useCuratedBoard ? guide!.board! : base.board;
  const localized = source.map((unit) => ({
    ...unit,
    items: unit.items.map((item) => localizeItem(item, map)),
  }));
  const board = useCuratedBoard || base.positioningNote ? localized : layoutBoard(localized, base.carry.id);
  const rawTransitions = base.transitions.length > 0 ? base.transitions : (guide?.transitions ?? []);
  const transitions = rawTransitions.map((transition) => ({
    ...transition,
    units: transition.units.map((unit) => ({
      ...unit,
      items: unit.items.map((item) => localizeItem(item, map)),
    })),
  }));

  return {
    ...base,
    board,
    carryItems: base.carryItems.map((item) => ({ ...item, name: localizeItem(item.name, map) })),
    itemSets: base.itemSets.map((set) => localizeItemSet(set, map)),
    positioningNote: base.positioningNote ?? guide?.positioningNote,
    transitions,
    commitNote:
      base.commitNote.startsWith("自動聚類結果") && guide?.commitNote ? guide.commitNote : base.commitNote,
  };
}
