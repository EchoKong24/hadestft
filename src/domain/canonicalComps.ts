import type { CompRecord, Dataset, MergedVariant, ServerId } from "./types";

const SERVERS: readonly ServerId[] = ["TW2", "KR", "NA1"];

/**
 * Unique 1-unit capstone/trait cluster keys and verified multi-trait splits that
 * represent the same underlying Set 19 comp family across different Riot clusterKeys
 * (e.g., Baron Nashor unlocks exclusively from Malzahar, Rakan caps out Choreographer
 * Ahri, Sona caps out Collab, Graves/Pyke/TF share the same OceanSong/Trickshot shell).
 */
export const CANONICAL_ARCHETYPE_TARGETS: Readonly<Record<string, string>> = {
  // Malzahar / Baron Nashor (MetaTFT: MALZAHAR > Lvl 7 reroll or 9 push for Baron)
  "DA_BaronNashor19|trait:DA_BaronNashor19_UniqueTrait": "DA_Malzahar19|trait:DA_Prodigy19",
  "DA_Malzahar19|trait:DA_Malzahar19_UniqueTrait": "DA_Malzahar19|trait:DA_Prodigy19",
  "DA_Alune19|trait:DA_Manager19": "DA_Malzahar19|trait:DA_Prodigy19",
  "DA_Alune19|trait:DA_Prodigy19": "DA_Malzahar19|trait:DA_Prodigy19",
  "DA_Lux19|trait:DA_Prodigy19": "DA_Malzahar19|trait:DA_Prodigy19",

  // Choreographer Ahri / Rakan / Nidalee / Garen caps
  "DA_Rakan19|trait:DA_Rakan19_UniqueTrait": "DA_19_Ahri|trait:DA_Choreographer19",
  "DA_Nidalee19|trait:DA_Nidalee19_UniqueTrait": "DA_19_Ahri|trait:DA_Choreographer19",
  "DA_Garen19|trait:DA_Garen19_UniqueTrait": "DA_19_Ahri|trait:DA_Choreographer19",

  // K/DA Ahri & Encore / IllBeats Yuumi (8/8 identical Ahri+Yuumi+Lucian+Illaoi+Garen+Leona board)
  "DA_Yuumi19|trait:DA_Encore19": "DA_19_Ahri|trait:DA_KDA19",
  "DA_Yuumi19|trait:DA_Illbeats19": "DA_19_Ahri|trait:DA_KDA19",

  // Lv10 Collab Sona
  "DA_Sona19|trait:DA_Sona19_UniqueTrait": "DA_Sona19|trait:DA_Collab19",

  // Lv9 Jazz / Mosher Smeech
  "DA_Smeech19|trait:DA_Mosher19": "DA_Smeech19|trait:DA_Jazz19",

  // Classical Jhin Encore / Arcanist Vlad split
  "DA_Jhin19|trait:DA_Encore19": "DA_Jhin19|trait:DA_Virtuosos19",
  "DA_Vladimir19|trait:DA_Arcanist19": "DA_Jhin19|trait:DA_Virtuosos19",

  // Hitmaker / 8-Bit Miss Fortune
  "DA_MissFortune19|trait:DA_MissFortune19_UniqueTrait": "DA_MissFortune19|trait:DA_Hitmaker19",

  // OceanSong / Swiftstriker Ashe
  "DA_Ashe19|trait:DA_Swiftstriker19": "DA_Ashe19|trait:DA_OceanSong19",

  // IllBeats / Trickshot Draven & Kai'Sa
  "DA_Draven19|trait:DA_Trickshot19": "DA_Draven19|trait:DA_Illbeats19",
  "DA_Kaisa19|trait:DA_Trickshot19": "DA_Draven19|trait:DA_Illbeats19",
  "DA_Kaisa19|trait:DA_KDA19": "DA_Draven19|trait:DA_Illbeats19",

  // OceanSong / Renegade / Trickshot / DemonVision Graves-Pyke-TF-Vayne shell
  "DA_Graves19|trait:DA_Renegade19": "DA_Graves19|trait:DA_OceanSong19",
  "DA_Pyke19|trait:DA_DemonVision19": "DA_Graves19|trait:DA_OceanSong19",
  "DA_Pyke19|trait:DA_Renegade19": "DA_Graves19|trait:DA_OceanSong19",
  "DA_TwistedFate19|trait:DA_Trickshot19": "DA_Graves19|trait:DA_OceanSong19",
  "DA_Vi19|trait:DA_Juggernaut19": "DA_Graves19|trait:DA_OceanSong19",
  "DA_Gnar19|trait:DA_Trickshot19": "DA_Graves19|trait:DA_OceanSong19",
  "DA_Vayne19|trait:DA_DemonVision19": "DA_Vayne19|trait:DA_Trickshot19",

  // Fast 9 Zeri / EDM Vi / Frontman & Disco Nunu
  "DA_Zeri19|trait:DA_Zeri19_UniqueTrait": "DA_Zeri19|trait:DA_Swiftstriker19",
  "DA_Vi19|trait:DA_EDM19": "DA_Zeri19|trait:DA_Swiftstriker19",
  "DA_Nunu19|trait:DA_Frontman19": "DA_Zeri19|trait:DA_Swiftstriker19",
  "DA_Nunu19|trait:DA_Nunu19_UniqueTrait": "DA_Zeri19|trait:DA_Swiftstriker19",

  // Hyperpop Ziggs & Indie Seraphine Reroll
  "DA_Seraphine19_Indie|trait:DA_Seraphine19_IndieTrait": "DA_Ziggs19|trait:DA_GlitterBomb19",
  "DA_Teemo19|trait:DA_GlitterBomb19": "DA_Ziggs19|trait:DA_GlitterBomb19",
  "DA_Lulu19|trait:DA_GlitterBomb19": "DA_Ziggs19|trait:DA_GlitterBomb19",
  "DA_Tristana19|trait:DA_GlitterBomb19": "DA_Ziggs19|trait:DA_GlitterBomb19",

  // Ionic Spark AP Vertical (Gwen + Aurora + Annie + Elise + Lux, distinct from Jazz Ionic Jinx)
  "DA_Aurora19|trait:DA_IonicSpark19": "DA_Gwen19|trait:DA_IonicSpark19",
  "DA_Annie19|trait:DA_IonicSpark19": "DA_Gwen19|trait:DA_IonicSpark19",
  "DA_Elise19|trait:DA_IonicSpark19": "DA_Gwen19|trait:DA_IonicSpark19",
  "DA_Lux19|trait:DA_IonicSpark19": "DA_Gwen19|trait:DA_IonicSpark19",

  // Renegade Evelynn / True Damage Qiyana
  "DA_Qiyana19|trait:DA_TrueDamage19": "DA_Evelynn19|trait:DA_Renegade19",

  // Renegade Aurora / DemonVision Locke
  "DA_Locke19|trait:DA_DemonVision19": "DA_Aurora19|trait:DA_Renegade19",

  // Pentakill Mordekaiser / Kayle
  "DA_Kayle19|trait:DA_Pentakill19": "DA_Mordekaiser19|trait:DA_Pentakill19",

  // Slayer Briar / Yasuo
  "DA_Yasuo19|trait:DA_Mosher19": "DA_Briar19|trait:DA_Mosher19",

  // True Damage Senna / Yasuo / Hitmaker Senna
  "DA_Yasuo19|trait:DA_TrueDamage19": "DA_Senna19|trait:DA_TrueDamage19",
  "DA_Senna19|trait:DA_Hitmaker19": "DA_Senna19|trait:DA_TrueDamage19",

  // Jazz Bard / Lucian
  "DA_Lucian19|trait:DA_Jazz19": "DA_Bard19|trait:DA_Jazz19",
};

function compTotalGames(comp: CompRecord): number {
  return SERVERS.reduce((sum, s) => sum + (comp.servers[s]?.games ?? 0), 0);
}

function accumulateServers(target: CompRecord, donor: CompRecord): CompRecord["servers"] {
  const next = { ...target.servers };
  for (const server of SERVERS) {
    const a = target.servers[server];
    const b = donor.servers[server];
    next[server] = {
      games: (a?.games ?? 0) + (b?.games ?? 0),
      wins: (a?.wins ?? 0) + (b?.wins ?? 0),
      top4: (a?.top4 ?? 0) + (b?.top4 ?? 0),
      placementSum: (a?.placementSum ?? 0) + (b?.placementSum ?? 0),
      uniquePlayers: (a?.uniquePlayers ?? 0) + (b?.uniquePlayers ?? 0),
    };
  }
  return next;
}

function addVariant(
  variants: Map<string, MergedVariant>,
  entry: MergedVariant,
): void {
  if (entry.games <= 0) return;
  const existing = variants.get(entry.id);
  if (existing) {
    variants.set(entry.id, { ...existing, games: existing.games + entry.games });
  } else {
    variants.set(entry.id, { ...entry });
  }
}

export function applyCanonicalArchetypeMerges(
  dataset: Dataset,
  aliases: Map<string, string>,
): { dataset: Dataset; aliases: Map<string, string> } {
  const byClusterKey = new Map<string, CompRecord>();
  for (const comp of dataset.comps) {
    if (!byClusterKey.has(comp.clusterKey)) {
      byClusterKey.set(comp.clusterKey, comp);
    }
  }

  const donorsByTargetId = new Map<string, CompRecord[]>();
  const absorbedIds = new Set<string>();

  for (const comp of dataset.comps) {
    const targetClusterKey = CANONICAL_ARCHETYPE_TARGETS[comp.clusterKey];
    if (!targetClusterKey || targetClusterKey === comp.clusterKey) continue;
    const target = byClusterKey.get(targetClusterKey);
    if (!target || target.id === comp.id || target.clusterKey === comp.clusterKey) continue;
    absorbedIds.add(comp.id);
    const list = donorsByTargetId.get(target.id) ?? [];
    list.push(comp);
    donorsByTargetId.set(target.id, list);
  }

  if (absorbedIds.size === 0) {
    return { dataset, aliases };
  }

  const nextComps: CompRecord[] = [];
  for (const comp of dataset.comps) {
    if (absorbedIds.has(comp.id)) continue;
    const donors = donorsByTargetId.get(comp.id);
    if (!donors || donors.length === 0) {
      nextComps.push(comp);
      continue;
    }

    let merged: CompRecord = { ...comp };
    const variants = new Map<string, MergedVariant>();
    for (const v of comp.mergedVariants ?? []) {
      addVariant(variants, v);
    }

    for (const donor of donors) {
      aliases.set(donor.id, comp.id);
      for (const [aliasFrom, aliasTo] of aliases.entries()) {
        if (aliasTo === donor.id) aliases.set(aliasFrom, comp.id);
      }

      const absorbedAlreadyCounted = (donor.mergedVariants ?? []).reduce((s, v) => s + v.games, 0);
      const donorBaseGames = Math.max(0, compTotalGames(donor) - absorbedAlreadyCounted);
      addVariant(variants, {
        id: donor.id,
        name: donor.name,
        carryId: donor.carry.id,
        carryName: donor.carry.name,
        games: donorBaseGames,
      });
      for (const v of donor.mergedVariants ?? []) {
        addVariant(variants, v);
      }

      merged = {
        ...merged,
        servers: accumulateServers(merged, donor),
      };
    }

    const sortedVariants = [...variants.values()].sort(
      (a, b) => b.games - a.games || a.id.localeCompare(b.id),
    );

    nextComps.push({
      ...merged,
      mergedVariants: sortedVariants.length > 0 ? sortedVariants : undefined,
    });
  }

  return {
    dataset: { ...dataset, comps: nextComps },
    aliases,
  };
}
