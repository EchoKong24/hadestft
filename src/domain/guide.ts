import { itemLabelMap, resolveItem } from "./liveBoard";
import type { ReferenceData } from "./reference";
import type { AugmentCategory, AugmentEntry, CompRecord, CompTrend } from "./types";

export interface LevelStep {
  stage: string;
  level: string;
  action: string;
}

export interface TempoGuide {
  label: string;
  difficulty: "簡單" | "中等" | "高難";
  steps: LevelStep[];
}

export function compTempo(comp: CompRecord): TempoGuide {
  const carryUnit = comp.board.find((unit) => unit.id === comp.carry.id);
  const cost = carryUnit?.cost ?? 4;
  const stars = carryUnit?.stars ?? 2;
  const boardSlots = comp.board.reduce(
    (sum, unit) => sum + (unit.id === "DA_BaronNashor19" ? 2 : 1),
    0,
  );
  const hasSona = comp.board.some((unit) => unit.id === "DA_Sona19");
  const hasSmeech = comp.board.some((unit) => unit.id === "DA_Smeech19");

  if (hasSona || boardSlots >= 10) {
    return {
      label: "營運上 10",
      difficulty: "高難",
      steps: [
        { stage: "2-1", level: "4 級", action: "拿經濟／經驗符文並用連勝打工保血量" },
        { stage: "3-2", level: "6 級", action: "存 50 金利息不亂 D，穩定過渡到高費陣容" },
        { stage: "4-2", level: "8 級", action: "小抽兩星四費鎖血，準備 5 階段連跳 9 升 10" },
        { stage: "5-5 / 6-1", level: "10 級", action: "上 10 級解鎖並補齊最終終局棋盤" },
      ],
    };
  }
  if (cost <= 1 && stars >= 3) {
    return {
      label: "賭 1 費",
      difficulty: "簡單",
      steps: [
        { stage: "2-1", level: "不升等", action: "連敗或保經濟存 50 金" },
        { stage: "3-1", level: "4 級", action: "大抽或慢 D 追主 C 3★" },
        { stage: "4-1", level: "6 級", action: "補齊關鍵羈絆穩血" },
        { stage: "5-1", level: "8 級", action: "補高費副坦與功能卡" },
      ],
    };
  }
  if (cost === 2 && stars >= 3) {
    return {
      label: "6 級慢 D",
      difficulty: "簡單",
      steps: [
        { stage: "2-1", level: "4 級", action: "留體系低費牌穩血" },
        { stage: "3-2", level: "6 級", action: "卡 50 利息慢 D 追 2 費 3★" },
        { stage: "4-2", level: "7 級", action: "主 C 三星後拉等補羈絆" },
        { stage: "5-1", level: "8 級", action: "補 4–5 費上限卡" },
      ],
    };
  }
  if (cost === 3 && stars >= 3) {
    return {
      label: "7 級慢 D",
      difficulty: "中等",
      steps: [
        { stage: "2-1", level: "4 級", action: "打工過渡、優先做主 C 裝" },
        { stage: "3-2", level: "6 級", action: "小抽穩血不花光經濟" },
        { stage: "3-5 / 4-1", level: "7 級", action: "卡 50 利息慢 D 追 3 費 3★" },
        { stage: "5-1", level: "8–9 級", action: "補齊最終大羈絆與後期上限卡" },
      ],
    };
  }
  if (cost >= 5 || hasSmeech || boardSlots >= 9) {
    return {
      label: "營運九五",
      difficulty: "高難",
      steps: [
        { stage: "2-1", level: "4 級", action: "高戰力打工保血量與經濟" },
        { stage: "3-2", level: "6 級", action: "不亂 D，優先拿經濟符文" },
        { stage: "4-2", level: "8 級", action: "抽 2★ 四費過渡鎖血" },
        { stage: "5-1 / 5-2", level: "9 級", action: "轉出高費或 9 級解鎖終局陣容" },
      ],
    };
  }
  return {
    label: "快速升 8",
    difficulty: "中等",
    steps: [
      { stage: "2-1", level: "4 級", action: "用同羈絆低費打工保血" },
      { stage: "3-2", level: "6 級", action: "補前排穩血、存 50 利息" },
      { stage: "4-2", level: "8 級", action: "大抽找 2★ 四費主 C 與主坦" },
      { stage: "5-2", level: "9 級", action: "補 5 費上限卡收尾" },
    ],
  };
}

export function augmentPriority(entries: readonly AugmentEntry[]): AugmentCategory[] {
  const counts = new Map<AugmentCategory, number>();
  for (const entry of entries) {
    if (entry.category === "未分類") continue;
    counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
  }
  const order: AugmentCategory[] = ["裝備", "戰力", "經濟"];
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([category]) => category);
}

export function compTrend(currentScore: number, previousScore: number | undefined): CompTrend {
  if (previousScore === undefined) return "new";
  const diff = currentScore - previousScore;
  if (diff >= 1.0) return "up";
  if (diff <= -1.0) return "down";
  return "steady";
}

export interface BuilderUnit {
  id: string;
  row: number;
  col: number;
  stars: 1 | 2 | 3;
  items?: string[];
}

export function parseBuilderUnits(raw: string | undefined): BuilderUnit[] {
  if (!raw?.trim()) return [];
  const used = new Set<string>();
  const out: BuilderUnit[] = [];
  for (const token of raw.split(";")) {
    const match = token.trim().match(/^([A-Za-z0-9_]+)@([0-3]),([0-6])(?:,([1-3]))?(?::([A-Za-z0-9_|]+))?$/);
    if (!match) continue;
    const id = match[1]!;
    const row = Number(match[2]);
    const col = Number(match[3]);
    const stars = (match[4] ? Number(match[4]) : 2) as 1 | 2 | 3;
    const items = match[5]
      ? match[5].split("|").filter(Boolean).slice(0, 3)
      : undefined;
    const cell = `${row}:${col}`;
    if (used.has(cell)) continue;
    used.add(cell);
    out.push(items && items.length > 0 ? { id, row, col, stars, items } : { id, row, col, stars });
  }
  return out;
}

export function formatBuilderUnits(units: readonly BuilderUnit[]): string {
  return units
    .map((unit) => {
      const base = `${unit.id}@${unit.row},${unit.col},${unit.stars}`;
      return unit.items && unit.items.length > 0 ? `${base}:${unit.items.slice(0, 3).join("|")}` : base;
    })
    .join(";");
}

export interface BuilderTraitSummary {
  id: string;
  name: string;
  icon: string;
  count: number;
  breakpoints: number[];
  active: boolean;
  nextBreakpoint: number | null;
}

function resolveEmblemTrait(itemName: string, traitNames: ReadonlySet<string>): string | null {
  if (!itemName.endsWith("徽章")) return null;
  const stem = itemName.slice(0, -2);
  if (traitNames.has(stem)) return stem;
  const lower = stem.toLocaleLowerCase("zh-Hant");
  for (const name of traitNames) {
    if (name.toLocaleLowerCase("zh-Hant") === lower) return name;
  }
  if (stem === "搖滾" && traitNames.has("搖滾樂")) return "搖滾樂";
  return null;
}

export function computeBuilderTraits(
  placed: readonly BuilderUnit[],
  data: ReferenceData,
  extraCollabNames: readonly string[] = [],
): BuilderTraitSummary[] {
  const byId = new Map(data.champions.map((champ) => [champ.id, champ]));
  const itemById = new Map(data.items.map((item) => [item.id, item]));
  const traitByName = new Map(data.traits.map((trait) => [trait.name, trait]));
  const traitNames = new Set(traitByName.keys());
  const collabBonus = new Set(extraCollabNames);
  const uniqueUnits = new Set<string>();
  const counts = new Map<string, number>();

  for (const unit of placed) {
    const champ = byId.get(unit.id);
    if (!champ) continue;
    const unitTraits = new Set(champ.traits);
    if (collabBonus.has(champ.name)) unitTraits.add("合作");

    if (!uniqueUnits.has(unit.id)) {
      uniqueUnits.add(unit.id);
      for (const traitName of unitTraits) {
        counts.set(traitName, (counts.get(traitName) ?? 0) + 1);
      }
    }

    for (const itemId of unit.items ?? []) {
      const item = itemById.get(itemId);
      if (!item) continue;
      const emblemTrait = resolveEmblemTrait(item.name, traitNames);
      if (emblemTrait && !unitTraits.has(emblemTrait)) {
        counts.set(emblemTrait, (counts.get(emblemTrait) ?? 0) + 1);
      }
    }
  }

  return [...counts.entries()]
    .map(([name, count]) => {
      const meta = traitByName.get(name);
      const breakpoints = [
        ...new Set(
          (meta?.breakpoints ?? [])
            .map((bp) => Number(bp.level.match(/\d+/)?.[0] ?? ""))
            .filter((n) => Number.isFinite(n) && n > 0),
        ),
      ].sort((a, b) => a - b);
      const active = breakpoints.length > 0 && count >= breakpoints[0]!;
      const nextBreakpoint = breakpoints.find((bp) => bp > count) ?? null;
      return {
        id: meta?.id ?? name,
        name,
        icon: meta?.icon ?? "",
        count,
        breakpoints,
        active,
        nextBreakpoint,
      };
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || b.count - a.count || a.name.localeCompare(b.name, "zh-Hant"));
}

export function compBoardToBuilderUnits(
  board: readonly { id: string; name: string; icon?: string | null; row: number | null; col: number | null; stars?: number; items?: readonly string[] }[],
  data?: ReferenceData | null,
): BuilderUnit[] {
  const champById = new Set((data?.champions ?? []).map((c) => c.id));
  const champByName = new Map((data?.champions ?? []).map((c) => [c.name, c.id]));
  const itemByName = new Map((data?.items ?? []).map((i) => [i.name, i.id]));
  const labels = itemLabelMap(data?.items ?? []);
  const used = new Set<string>();
  const out: BuilderUnit[] = [];

  for (const unit of board) {
    const iconMatch = unit.icon?.match(/^champions\/([A-Za-z0-9_]+)\./);
    const id =
      (champById.has(unit.id) ? unit.id : undefined) ??
      iconMatch?.[1] ??
      champByName.get(unit.name) ??
      unit.id;
    const row = unit.row ?? 0;
    const col = unit.col ?? 0;
    const cell = `${row}:${col}`;
    if (used.has(cell) || row < 0 || row > 3 || col < 0 || col > 6) continue;
    used.add(cell);

    const stars = (unit.stars === 1 || unit.stars === 3 ? unit.stars : 2) as 1 | 2 | 3;
    const items = (unit.items ?? [])
      .map((name) => itemByName.get(resolveItem(name, labels).name))
      .filter((itemId): itemId is string => Boolean(itemId))
      .slice(0, 3);

    out.push(items.length > 0 ? { id, row, col, stars, items } : { id, row, col, stars });
  }
  return out;
}

export interface OpenerCompMatch {
  comp: CompRecord;
  craftableCarryItems: string[];
  partialCarryItems: string[];
  score: number;
}

/**
 * Given 1-4 opening components (by Traditional Chinese name, e.g. "暴風之劍", "格鬥手套"),
 * rank comps by how many of their primary carry items can be crafted or started immediately.
 */
export function recommendCompsByOpener(
  comps: readonly CompRecord[],
  selectedComponents: readonly string[],
  data: ReferenceData,
  limit = 4,
): OpenerCompMatch[] {
  if (selectedComponents.length === 0) return [];
  const counts = new Map<string, number>();
  for (const name of selectedComponents) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  const recipeByItemName = new Map<string, [string, string]>();
  for (const item of data.items) {
    if (item.recipe && item.recipe.length === 2) {
      recipeByItemName.set(item.name, [item.recipe[0]!, item.recipe[1]!]);
    }
  }

  const labels = itemLabelMap(data.items);
  const results: OpenerCompMatch[] = [];
  for (const comp of comps) {
    const craftableCarryItems: string[] = [];
    const partialCarryItems: string[] = [];
    let score = 0;

    for (const entry of comp.carryItems.slice(0, 6)) {
      const normalized = resolveItem(entry.name, labels).name;
      const recipe = recipeByItemName.get(normalized);
      if (!recipe) continue;
      const [a, b] = recipe;
      const canCraft = a === b ? (counts.get(a) ?? 0) >= 2 : (counts.get(a) ?? 0) >= 1 && (counts.get(b) ?? 0) >= 1;
      const hasOne = (counts.get(a) ?? 0) >= 1 || (counts.get(b) ?? 0) >= 1;
      if (canCraft) {
        craftableCarryItems.push(normalized);
        score += 3 + entry.rate * 2;
      } else if (hasOne) {
        partialCarryItems.push(normalized);
        score += 1 + entry.rate;
      }
    }

    if (score > 0) {
      results.push({ comp, craftableCarryItems, partialCarryItems, score });
    }
  }

  const sorted = results.sort(
    (a, b) =>
      b.craftableCarryItems.length - a.craftableCarryItems.length ||
      b.score - a.score ||
      a.comp.name.localeCompare(b.comp.name, "zh-Hant"),
  );
  return Number.isFinite(limit) ? sorted.slice(0, Math.max(0, limit)) : sorted;
}
