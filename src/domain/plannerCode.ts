import { formatBuilderUnits, parseBuilderUnits, type BuilderUnit } from "./guide";

const HADES_PREFIX = "HADES19:";
const RIOT_PREFIX = "02";
const RIOT_SUFFIX = "TFTSet19";
const RIOT_SLOTS = 10;

/**
 * Optional Riot in-game Team Planner 3-hex-digit ID map for Set 19 champions.
 * Populated as official client hex IDs are verified; never fabricated.
 */
export const SET19_PLANNER_HEX: Record<string, string> = {};

const HEX_TO_CHAMP_ID: Record<string, string> = Object.fromEntries(
  Object.entries(SET19_PLANNER_HEX).map(([champId, hex]) => [hex.toLowerCase(), champId]),
);

export interface DecodedPlannerPayload {
  format: "hades" | "riot";
  units: BuilderUnit[];
  collab: string[];
}

export function encodeHadesCode(units: readonly BuilderUnit[], collab: readonly string[] = []): string {
  const uPart = formatBuilderUnits(units);
  const cPart = collab.filter(Boolean).join(",");
  return cPart ? `${HADES_PREFIX}${uPart}#C=${cPart}` : `${HADES_PREFIX}${uPart}`;
}

export function encodeRiotPlannerCode(unitIds: readonly string[]): string | null {
  const unique = [...new Set(unitIds)].slice(0, RIOT_SLOTS);
  if (unique.length === 0) return null;
  const hexes: string[] = [];
  for (const id of unique) {
    const hex = SET19_PLANNER_HEX[id];
    if (!hex) return null;
    hexes.push(hex.toLowerCase().padStart(3, "0"));
  }
  while (hexes.length < RIOT_SLOTS) hexes.push("000");
  return `${RIOT_PREFIX}${hexes.join("")}${RIOT_SUFFIX}`;
}

export function decodePlannerCode(raw: string): DecodedPlannerPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith(HADES_PREFIX)) {
    const body = trimmed.slice(HADES_PREFIX.length);
    const [uPart = "", cRaw = ""] = body.split("#C=");
    const units = parseBuilderUnits(uPart);
    const collab = cRaw
      ? cRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    if (units.length === 0 && collab.length === 0) return null;
    return { format: "hades", units, collab };
  }

  // Standard Riot Team Planner code: 02 + 10 * 3-hex-digit slots + TFTSet19
  if (trimmed.startsWith(RIOT_PREFIX) && trimmed.endsWith(RIOT_SUFFIX)) {
    const hexBody = trimmed.slice(RIOT_PREFIX.length, -RIOT_SUFFIX.length);
    if (hexBody.length !== RIOT_SLOTS * 3 || !/^[0-9a-fA-F]+$/.test(hexBody)) return null;
    const units: BuilderUnit[] = [];
    for (let i = 0; i < RIOT_SLOTS; i++) {
      const slot = hexBody.slice(i * 3, i * 3 + 3).toLowerCase();
      if (slot === "000") continue;
      const champId = HEX_TO_CHAMP_ID[slot];
      if (!champId) continue;
      const row = i < 5 ? 0 : 3;
      const col = i < 5 ? i + 1 : i - 4;
      units.push({ id: champId, row, col, stars: 2 });
    }
    return units.length > 0 ? { format: "riot", units, collab: [] } : null;
  }

  // Fallback: raw builder URL query string (u=...)
  const rawUnits = parseBuilderUnits(trimmed);
  if (rawUnits.length > 0) {
    return { format: "hades", units: rawUnits, collab: [] };
  }

  return null;
}
