import groupsFile from "./collab-groups.json";

export interface CollabGroup {
  id: number;
  champions: string[];
}

export const SONA_NAME = groupsFile.sona;
export const COLLAB_GROUPS: CollabGroup[] = groupsFile.groups;

const allowed = new Set(COLLAB_GROUPS.flatMap((group) => group.champions));

export function collabPicks(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const picks: string[] = [];
  for (const name of names) {
    if (name === SONA_NAME || !allowed.has(name) || seen.has(name)) continue;
    seen.add(name);
    picks.push(name);
  }
  return picks;
}

export function matchingGroups(selected: readonly string[]): CollabGroup[] {
  const picks = collabPicks(selected);
  return COLLAB_GROUPS.filter((group) => picks.every((name) => group.champions.includes(name)));
}

/** Champions that appear in some, but not all, of the remaining groups. */
export function distinguishingChampions(groups: readonly CollabGroup[], selected: readonly string[]): { name: string; count: number }[] {
  const picks = new Set(collabPicks(selected));
  const counts = new Map<string, number>();
  for (const group of groups) {
    for (const name of group.champions) {
      if (picks.has(name) || name === SONA_NAME) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([, count]) => count < groups.length)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.count - b.count || a.name.localeCompare(b.name, "zh-Hant"));
}

export interface OverlapComp {
  id: string;
  name: string;
  sharedUnits: string[];
  sharedTraits: string[];
}

export function recommendTransitions(
  group: readonly string[],
  traitsByChampion: ReadonlyMap<string, readonly string[]>,
  comps: readonly { id: string; name: string; units: readonly string[]; traits: readonly string[] }[],
): OverlapComp[] {
  const members = new Set(group);
  const ranked = comps
    .map((comp) => {
      const sharedUnits = [...new Set(comp.units.filter((name) => members.has(name)))];
      const sharedUnitTraits = new Set<string>();
      for (const name of sharedUnits) {
        for (const trait of traitsByChampion.get(name) ?? []) {
          if (trait !== "合作") sharedUnitTraits.add(trait);
        }
      }
      const sharedTraits = [...new Set(comp.traits.filter((name) => sharedUnitTraits.has(name)))];
      return { id: comp.id, name: comp.name, sharedUnits, sharedTraits };
    })
    .filter((row) => row.sharedUnits.length >= 2 || (row.sharedUnits.length >= 1 && row.sharedTraits.length >= 1));
  const weight = (row: OverlapComp) => row.sharedUnits.length * 3 + row.sharedTraits.length * 2;
  ranked.sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name, "zh-Hant"));
  return ranked.slice(0, 5);
}
