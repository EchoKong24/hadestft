import { resolveItem, type ItemLabel } from "./liveBoard";
import type { BoardUnit } from "./types";
import type { ViewComp } from "./view";

export interface ComparedItem {
  name: string;
  icon: string | null;
}

export interface CompComparison {
  sharedUnits: BoardUnit[];
  onlyAUnits: BoardUnit[];
  onlyBUnits: BoardUnit[];
  overlapRatio: number;
  sharedItems: ComparedItem[];
  onlyAItems: ComparedItem[];
  onlyBItems: ComparedItem[];
}

function uniqueUnits(board: readonly BoardUnit[]): BoardUnit[] {
  const seen = new Set<string>();
  const out: BoardUnit[] = [];
  for (const unit of board) {
    if (seen.has(unit.id)) continue;
    seen.add(unit.id);
    out.push(unit);
  }
  return out;
}

function extractCoreItems(comp: ViewComp["comp"], itemMap: ReadonlyMap<string, ItemLabel>): ComparedItem[] {
  const seen = new Set<string>();
  const out: ComparedItem[] = [];
  const push = (raw: string) => {
    const resolved = resolveItem(raw, itemMap);
    if (!resolved.name || seen.has(resolved.name)) return;
    seen.add(resolved.name);
    out.push({ name: resolved.name, icon: resolved.icon });
  };

  for (const entry of comp.carryItems.slice(0, 6)) {
    push(entry.name);
  }
  const carryUnit = comp.board.find((u) => u.id === comp.carry.id);
  for (const raw of carryUnit?.items ?? []) {
    push(raw);
  }
  return out;
}

export function compareViewComps(
  a: ViewComp,
  b: ViewComp,
  itemMap: ReadonlyMap<string, ItemLabel> = new Map(),
): CompComparison {
  const unitsA = uniqueUnits(a.comp.board);
  const unitsB = uniqueUnits(b.comp.board);
  const idsA = new Set(unitsA.map((u) => u.id));
  const idsB = new Set(unitsB.map((u) => u.id));

  const sharedUnits = unitsA
    .filter((u) => idsB.has(u.id))
    .sort((x, y) => y.cost - x.cost || x.name.localeCompare(y.name, "zh-Hant"));
  const onlyAUnits = unitsA
    .filter((u) => !idsB.has(u.id))
    .sort((x, y) => y.cost - x.cost || x.name.localeCompare(y.name, "zh-Hant"));
  const onlyBUnits = unitsB
    .filter((u) => !idsA.has(u.id))
    .sort((x, y) => y.cost - x.cost || x.name.localeCompare(y.name, "zh-Hant"));

  const denom = Math.max(1, Math.min(unitsA.length, unitsB.length));
  const overlapRatio = sharedUnits.length / denom;

  const itemsA = extractCoreItems(a.comp, itemMap);
  const itemsB = extractCoreItems(b.comp, itemMap);
  const namesA = new Set(itemsA.map((i) => i.name));
  const namesB = new Set(itemsB.map((i) => i.name));

  const sharedItems = itemsA.filter((i) => namesB.has(i.name));
  const onlyAItems = itemsA.filter((i) => !namesB.has(i.name)).slice(0, 6);
  const onlyBItems = itemsB.filter((i) => !namesA.has(i.name)).slice(0, 6);

  return {
    sharedUnits,
    onlyAUnits,
    onlyBUnits,
    overlapRatio,
    sharedItems,
    onlyAItems,
    onlyBItems,
  };
}
