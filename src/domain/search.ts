import { localizeItem, type ItemLabel } from "./liveBoard";
import type { CompRecord } from "./types";

export function compMatches(
  comp: CompRecord,
  needle: string,
  itemMap?: ReadonlyMap<string, ItemLabel>,
): boolean {
  const tokens = needle
    .trim()
    .toLocaleLowerCase("zh-Hant")
    .split(/[\s,、+]+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const label = (raw: string) => (itemMap ? localizeItem(raw, itemMap) : raw);
  const haystack = [
    comp.name,
    comp.carry.name,
    comp.signature.name,
    comp.augments.pattern,
    ...comp.board.map((unit) => unit.name),
    ...comp.board.flatMap((unit) => unit.items.map(label)),
    ...comp.traits.map((trait) => trait.name),
    ...comp.augments.entries.map((augment) => augment.name),
    ...comp.itemSets.flatMap((set) => set.items.map((item) => label(item.name))),
    ...comp.carryItems.map((item) => label(item.name)),
    ...(comp.mergedVariants?.map((variant) => variant.carryName) ?? []),
  ]
    .join("\n")
    .toLocaleLowerCase("zh-Hant");
  return tokens.every((token) => haystack.includes(token));
}

export interface RelatedComp {
  id: string;
  name: string;
  shared: string[];
}

/** Comps that share the most transition units. Ties stay tied; nothing is chosen past that. */
export function relatedComps(
  unitNames: readonly string[],
  comps: readonly { id: string; name: string; units: readonly string[] }[],
  currentId: string,
): RelatedComp[] {
  const wanted = new Set(unitNames);
  const scored = comps
    .filter((comp) => comp.id !== currentId)
    .map((comp) => ({
      id: comp.id,
      name: comp.name,
      shared: [...new Set(comp.units.filter((name) => wanted.has(name)))],
    }))
    .filter((comp) => comp.shared.length >= 2);
  if (scored.length === 0) return [];
  const best = Math.max(...scored.map((comp) => comp.shared.length));
  return scored.filter((comp) => comp.shared.length === best).slice(0, 3);
}
