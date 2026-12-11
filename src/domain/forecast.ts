import { localizeItem, normItemCode, type ItemLabel } from "./liveBoard";
import type { CompRecord } from "./types";

export const FORECAST_PATCH = "19.1c";
export const OBSERVED_PATCH = "19.1c";
export const NEXT_PATCH = "19.2";
export const NEXT_PATCH_DATE = "2026-12-15";

export type ForecastCall = "up" | "down" | "unchanged";
export type NoteDirection = "buff" | "nerf";

export interface PatchNote {
  id: string;
  direction: NoteDirection;
  summary: string;
  champions?: string[];
  /** Match these unit ids. Used when two champions share a name, such as the two Akalis. */
  championIds?: string[];
  traits?: string[];
  items?: string[];
  /** Match raw Riot item ids (e.g. DA_Artifact_GoldCollector) even before reference.json loads. */
  itemIds?: string[];
  augments?: string[];
  /** The bulletin did not name a champion. Mention it, but do not treat it as a confirmed unit change. */
  uncertain?: boolean;
  /** Show on the page, and do not attach it to a composition. */
  unassigned?: boolean;
}

/**
 * 19.1c balance changes, written as short notes for the predictor.
 * The Synthwave shield line did not name a champion. Reference data has one
 * 4-cost 合成波 champion, 蓋倫, so that nerf is attributed to him.
 */
export const PATCH_19_1C: PatchNote[] = [
  {
    id: "illbeats",
    direction: "nerf",
    traits: ["IllBeats"],
    summary: "IllBeats 分貝門檻 10/15/18 改為 10/16/18，4 件套加強從 65% 降到 50%。",
  },
  {
    id: "ionic",
    direction: "buff",
    traits: ["Ionic Spark"],
    summary: "Ionic Spark 5 羈絆的物攻／魔攻從 22% 提到 25%。",
  },
  {
    id: "kda",
    direction: "nerf",
    traits: ["K/DA"],
    summary: "K/DA 三星的回魔從 10% 降到 8%。",
  },
  {
    id: "pentakill",
    direction: "buff",
    traits: ["殺五社"],
    summary: "殺五社物攻／魔攻從 15/30/35% 改為 15/35/40%。",
  },
  {
    id: "illaoi",
    direction: "buff",
    champions: ["伊羅旖"],
    summary: "伊羅旖每次施放的名氣 2→3，所需名氣 185→175。",
  },
  {
    id: "kaisa",
    direction: "buff",
    champions: ["凱莎"],
    summary: "凱莎技能傷害 33/50/80 物攻改為 35/53/85。",
  },
  {
    id: "garen-synthwave",
    direction: "nerf",
    champions: ["蓋倫"],
    traits: ["合成波"],
    summary:
      "合成波護盾吸收治療與護盾的比例 50%→40%，持續 6 秒→4 秒。公告沒有寫英雄名字；圖鑑裡唯一的 4 費合成波是蓋倫。",
  },
  {
    id: "vayne",
    direction: "nerf",
    champions: ["汎"],
    summary: "汎的減傷從 50% 降到 40%。",
  },
  {
    id: "wukong",
    direction: "buff",
    champions: ["悟空"],
    summary: "悟空治療 375/450 魔攻改為 400/500。",
  },
  {
    id: "yone",
    direction: "buff",
    champions: ["犽凝"],
    summary: "犽凝終結斬擊傷害 200/300 改為 235/350，心鋼之聲偏向的物防削減從 25% 提到 30%。",
  },
  {
    id: "akali-td",
    direction: "buff",
    champions: ["阿卡莉"],
    championIds: ["DA_Akali_TrueDamage19"],
    summary: "True Damage 阿卡莉單體傷害 520/780 魔攻改為 550/835，技能中的減傷 25%→30%。這條不套用在 K/DA 阿卡莉。",
  },
  {
    id: "aphelios-mana",
    direction: "nerf",
    champions: ["亞菲利歐"],
    summary: "亞菲利歐法力 40/180 改為 50/180，開技變慢。",
  },
  {
    id: "aphelios-damage",
    direction: "buff",
    champions: ["亞菲利歐"],
    summary: "亞菲利歐環刃傷害 8/12 物攻改為 9/14。",
  },
  {
    id: "gwen",
    direction: "buff",
    champions: ["關"],
    summary: "關的分裂技能傷害 830/1300 魔攻改為 870/1375。",
  },
  {
    id: "leesin-health",
    direction: "buff",
    champions: ["李星"],
    summary: "李星生命 1200→1300。",
  },
  {
    id: "leesin-base",
    direction: "buff",
    champions: ["李星"],
    summary: "李星技能基礎傷害 175/280 物攻改為 200/320。",
  },
  {
    id: "leesin-third",
    direction: "nerf",
    champions: ["李星"],
    summary: "李星第三擊傷害從基礎的 250% 降到 225%。",
  },
  {
    id: "mordekaiser",
    direction: "buff",
    champions: ["魔鬥凱薩"],
    summary: "魔鬥凱薩生命 1200→1250，猛擊傷害 300/480 魔攻改為 315/500。",
  },
  {
    id: "smeech",
    direction: "nerf",
    champions: ["斯米奇"],
    summary: "斯米奇範圍傷害 315/475 物攻改為 225/350，單體傷害 215/325 改為 200/300。",
  },
  {
    id: "twisted-fate",
    direction: "nerf",
    champions: ["逆命"],
    summary: "逆命四條的兌現從兩張 4 費改為一張 4 費加一張 3 費，金幣 8→6。",
  },
  {
    id: "zeri",
    direction: "nerf",
    champions: ["婕莉"],
    summary: "婕莉技能穿甲從 40% 降到 35%。",
  },
  {
    id: "collector",
    direction: "nerf",
    items: ["金幣蒐集者"],
    itemIds: ["DA_Artifact_GoldCollector", "TFT9_Item_OrnnGoldCollector"],
    summary: "金幣蒐集者掉錢機率從 33% 降到 25%。",
  },
  {
    id: "prodigy-emblem",
    direction: "buff",
    items: ["不世之才徽章"],
    itemIds: ["DA_Prodigy19_Emblem"],
    summary: "不世之才徽章每 1% 生命的法力從 10 提到 15。",
  },
  {
    id: "heartsteel-tour",
    direction: "buff",
    augments: ["心鋼之聲稜鏡巡演", "心鋼之聲稜鏡巡演+"],
    summary: "心鋼之聲稜鏡巡演的傷害與格擋門檻下調，任務較容易完成。",
  },
  {
    id: "renekton-lifeguard",
    direction: "nerf",
    augments: ["救生員值勤中"],
    summary: "雷尼克頓英雄強化「救生員值勤中」每秒被動物攻加成從 12% 降到 9%。",
  },
  {
    id: "double-up",
    direction: "buff",
    unassigned: true,
    summary: "雙人模式的任務門檻有改。這不影響單人排位陣容，所以不套用。",
  },
];

export interface ForecastReason {
  noteId: string;
  direction: NoteDirection | "none";
  summary: string;
  because: string;
}

export interface CompForecast {
  compId: string;
  call: ForecastCall;
  reasons: ForecastReason[];
}

const WEIGHT = { carry: 4, signature: 3, board: 2, trait: 1, item: 2, augment: 2 } as const;

function signed(direction: NoteDirection, weight: number): number {
  return direction === "buff" ? weight : -weight;
}

function traitNames(comp: CompRecord): string[] {
  return comp.traits.map((trait) => trait.name);
}

function isTrueDamageAkali(unitId: string, comp: CompRecord): boolean {
  if (/TrueDamage/i.test(unitId)) return true;
  if (/KDA/i.test(unitId)) return false;
  return traitNames(comp).includes("True Damage") || comp.signature.name === "True Damage";
}

function championHit(note: PatchNote, comp: CompRecord, unit: { id: string; name: string }): boolean {
  if (note.id === "akali-td") {
    if (unit.name !== "阿卡莉" && !note.championIds?.includes(unit.id)) return false;
    return isTrueDamageAkali(unit.id, comp);
  }
  if (note.championIds?.some((id) => unit.id === id)) return true;
  return Boolean(note.champions?.includes(unit.name));
}

export function forecastComp(
  comp: CompRecord,
  notes: readonly PatchNote[] = PATCH_19_1C,
  itemMap?: ReadonlyMap<string, ItemLabel>,
): CompForecast {
  const reasons: ForecastReason[] = [];
  let score = 0;
  const traits = traitNames(comp);
  const rawItems = [
    ...comp.carryItems.map((item) => item.name),
    ...comp.itemSets.flatMap((set) => set.items.map((item) => item.name)),
    ...comp.board.flatMap((unit) => unit.items),
  ];
  const itemNames = new Set<string>(
    rawItems.map((raw) => (itemMap ? localizeItem(raw, itemMap) : raw)),
  );
  const itemCodes = new Set<string>(rawItems.map((raw) => normItemCode(raw)));
  const augmentNames = new Set(comp.augments.entries.map((entry) => entry.name));

  for (const note of notes) {
    if (note.unassigned) continue;
    if (note.uncertain) {
      if (note.traits?.includes(comp.signature.name) && comp.signature.type === "trait") {
        reasons.push({
          noteId: note.id,
          direction: note.direction,
          summary: note.summary,
          because: `標記 ${comp.signature.name}`,
        });
        score += signed(note.direction, 1);
      }
      continue;
    }
    let best: { weight: number; because: string } | null = null;
    const consider = (weight: number, because: string) => {
      const used = note.uncertain ? 1 : weight;
      if (!best || used > best.weight) best = { weight: used, because };
      return best;
    };
    if (championHit(note, comp, comp.carry)) best = consider(WEIGHT.carry, `主C ${comp.carry.name}`);
    for (const unit of comp.board) {
      if (unit.id === comp.carry.id || unit.name === comp.carry.name) continue;
      if (championHit(note, comp, unit)) best = consider(WEIGHT.board, `棋盤有 ${unit.name}`);
    }
    if (note.traits?.includes(comp.signature.name) && comp.signature.type === "trait") {
      best = consider(WEIGHT.signature, `標記 ${comp.signature.name}`);
    }
    for (const trait of note.traits ?? []) {
      if (trait === comp.signature.name) continue;
      if (traits.includes(trait)) best = consider(WEIGHT.trait, `羈絆 ${trait}`);
    }
    for (const item of note.items ?? []) {
      const hitById = note.itemIds?.some((id) => itemCodes.has(normItemCode(id)));
      if (itemNames.has(item) || hitById) best = consider(WEIGHT.item, `裝備 ${item}`);
    }
    for (const augment of note.augments ?? []) {
      if (augmentNames.has(augment)) best = consider(WEIGHT.augment, `符文 ${augment}`);
    }
    if (!best) continue;
    reasons.push({
      noteId: note.id,
      direction: note.direction,
      summary: note.summary,
      because: best.because,
    });
    score += signed(note.direction, best.weight);
  }

  const call: ForecastCall = score > 0 ? "up" : score < 0 ? "down" : "unchanged";
  if (reasons.length === 0) {
    reasons.push({
      noteId: "none",
      direction: "none",
      summary: "19.1c 公告沒有直接改到這套的主C、標記、棋盤英雄、裝備或符文。",
      because: "沒有對上的改動",
    });
  }
  return { compId: comp.id, call, reasons };
}

export function forecastComps(
  comps: readonly CompRecord[],
  notes: readonly PatchNote[] = PATCH_19_1C,
  itemMap?: ReadonlyMap<string, ItemLabel>,
): CompForecast[] {
  return comps.map((comp) => forecastComp(comp, notes, itemMap));
}

export const FORECAST_CALL_LABEL: Record<ForecastCall, string> = {
  up: "看升",
  down: "看跌",
  unchanged: "持平",
};
