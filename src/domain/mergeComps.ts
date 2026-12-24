import { applyCanonicalArchetypeMerges } from "./canonicalComps";
import {
  SERVERS,
  compositeScore,
  equalWeight,
  serverTop4Rate,
  serverWinRate,
  totalGames,
} from "./score";
import type { CompRecord, Dataset, MergedVariant, ServerId, ServerStats } from "./types";

/**
 * Minimum board unit overlap (common / min(|A|, |B|)) required to merge a
 * lower-frequency carry split into the most-played main carry within the same
 * signature trait.
 */
export const SAME_SIGNATURE_OVERLAP_THRESHOLD = 0.75;

export interface MergedDatasetResult {
  dataset: Dataset;
  /** Maps absorbed sub-comp ids to their canonical primary comp id. */
  aliases: Map<string, string>;
}

function rawScoreOf(comp: CompRecord): number {
  const top4 = equalWeight(comp.servers, serverTop4Rate);
  const win = equalWeight(comp.servers, serverWinRate);
  return compositeScore(top4, win);
}

function sumServerStats(
  a: Record<ServerId, ServerStats>,
  b: Record<ServerId, ServerStats>,
): Record<ServerId, ServerStats> {
  const out = {} as Record<ServerId, ServerStats>;
  for (const server of SERVERS) {
    const left = a[server];
    const right = b[server];
    const games = left.games + right.games;
    out[server] = {
      games,
      wins: left.wins + right.wins,
      top4: left.top4 + right.top4,
      placementSum: left.placementSum + right.placementSum,
      uniquePlayers: Math.min(left.uniquePlayers + right.uniquePlayers, games),
    };
  }
  return out;
}

/**
 * Merges secondary/late-game carry splits (e.g. 5-cost Nidalee or 7-cost Rakan
 * splitting off from 4-cost Ahri under 編舞者) into the most-played main carry
 * within the same signature trait when their boards overlap heavily (>= 75%)
 * and the secondary board contains the primary carry.
 */
export function mergeSameSignatureComps(dataset: Dataset): MergedDatasetResult {
  const aliases = new Map<string, string>();
  const canonical = applyCanonicalArchetypeMerges(dataset, aliases);
  const bySignature = new Map<string, CompRecord[]>();
  const signatureOrder: string[] = [];

  for (const comp of canonical.dataset.comps) {
    const sigKey = `${comp.signature.type}:${comp.signature.id}`;
    let list = bySignature.get(sigKey);
    if (!list) {
      list = [];
      bySignature.set(sigKey, list);
      signatureOrder.push(sigKey);
    }
    list.push(comp);
  }

  const mergedComps: CompRecord[] = [];

  for (const sigKey of signatureOrder) {
    const list = bySignature.get(sigKey)!;
    // Only merge trait-signature comps; exclusive hero-augment lines remain distinct.
    if (list.length <= 1 || list[0]!.signature.type !== "trait") {
      mergedComps.push(...list);
      continue;
    }

    const sorted = [...list].sort((a, b) => {
      const gamesDiff = totalGames(b.servers) - totalGames(a.servers);
      if (gamesDiff !== 0) return gamesDiff;
      const scoreDiff = rawScoreOf(b) - rawScoreOf(a);
      if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
      return a.id.localeCompare(b.id);
    });

    interface Group {
      primary: CompRecord;
      primaryUnits: Set<string>;
      servers: Record<ServerId, ServerStats>;
      variants: MergedVariant[];
    }

    const groups: Group[] = [];

    for (const comp of sorted) {
      const compUnits = new Set(comp.board.map((u) => u.id));
      let matched: Group | null = null;

      if (compUnits.size > 0) {
        for (const group of groups) {
          if (group.primaryUnits.size === 0) continue;
          if (!compUnits.has(group.primary.carry.id)) continue;
          let common = 0;
          for (const unitId of compUnits) {
            if (group.primaryUnits.has(unitId)) common++;
          }
          const denom = Math.min(compUnits.size, group.primaryUnits.size);
          if (common / denom >= SAME_SIGNATURE_OVERLAP_THRESHOLD) {
            matched = group;
            break;
          }
        }
      }

      if (matched) {
        matched.servers = sumServerStats(matched.servers, comp.servers);
        aliases.set(comp.id, matched.primary.id);
        for (const [aliasFrom, aliasTo] of aliases.entries()) {
          if (aliasTo === comp.id) aliases.set(aliasFrom, matched.primary.id);
        }
        const alreadyAccounted = (comp.mergedVariants ?? []).reduce((s, v) => s + v.games, 0);
        const subGames = Math.max(0, totalGames(comp.servers) - alreadyAccounted);
        if (subGames > 0) {
          matched.variants.push({
            id: comp.id,
            name: comp.name,
            carryId: comp.carry.id,
            carryName: comp.carry.name,
            games: subGames,
          });
        }
        for (const variant of comp.mergedVariants ?? []) {
          matched.variants.push(variant);
        }
      } else {
        groups.push({
          primary: comp,
          primaryUnits: compUnits,
          servers: comp.servers,
          variants: [...(comp.mergedVariants ?? [])],
        });
      }
    }

    for (const group of groups) {
      if (group.variants.length === 0) {
        mergedComps.push(group.primary);
      } else {
        const sortedVariants = [...group.variants].sort(
          (a, b) => b.games - a.games || a.id.localeCompare(b.id),
        );
        mergedComps.push({
          ...group.primary,
          servers: group.servers,
          mergedVariants: sortedVariants,
        });
      }
    }
  }

  return {
    dataset: {
      ...canonical.dataset,
      comps: mergedComps,
    },
    aliases,
  };
}
