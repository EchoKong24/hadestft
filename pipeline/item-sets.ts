import type { ItemRole } from "../src/domain/types";

export interface RawItemSet {
  role: ItemRole;
  unitId: string;
  items: [string, string, string];
  games: number;
  wins: number;
}

function set(
  role: ItemRole,
  unitId: string,
  items: [string, string, string],
  games: number,
  wins: number,
): RawItemSet {
  return { role, unitId, items, games, wins };
}

const ad = ["無盡之刃", "最後耳語", "巨人殺手"] as [string, string, string];
const adRage = ["鬼索的狂暴之刃", "無盡之刃", "最後耳語"] as [string, string, string];
const adSustain = ["嗜血者", "泰坦的決意", "正義手套"] as [string, string, string];
const ap = ["死亡之帽", "寶石手套", "精進之矛"] as [string, string, string];
const apMana = ["死亡之帽", "大天使之杖", "藍Buff"] as [string, string, string];
const apBurn = ["死亡之帽", "寶石手套", "黑魔禁書"] as [string, string, string];
const tank = ["好戰者鎧甲", "龍之爪", "刺藤胸甲"] as [string, string, string];
const tankGarg = ["石像鬼磐核", "龍之爪", "皇冠守衛"] as [string, string, string];
const bruiser = ["泰坦的決意", "嗜血者", "無盡之刃"] as [string, string, string];

/** Sample finished sets. games/wins are illustrative, not a live crawl. */
export const ITEM_SETS: Record<string, RawItemSet[]> = {
  "spark-jinx": [
    set("主C", "jinx", ad, 210, 52),
    set("主C", "jinx", adRage, 36, 11),
    set("主坦", "shyvana", tank, 148, 33),
    set("主坦", "shyvana", tankGarg, 72, 14),
    set("副C", "senna", adSustain, 96, 18),
  ],
  "encore-jinx": [
    set("主C", "jinx", adRage, 120, 31),
    set("主C", "jinx", ["海妖之怒", "無盡之刃", "最後耳語"], 64, 14),
    set("主坦", "galio", tank, 88, 20),
    set("副C", "senna", ["無盡之刃", "巨人殺手", "正義手套"], 70, 15),
  ],
  "kda-ahri": [
    set("主C", "ahri", ap, 160, 36),
    set("主C", "ahri", apMana, 74, 14),
    set("主坦", "leona", tank, 130, 26),
    set("副C", "kaisa", apBurn, 90, 17),
  ],
  "rock-vayne": [
    set("主C", "vayne", ad, 140, 30),
    set("主坦", "olaf", bruiser, 100, 18),
    set("副C", "varus", adRage, 66, 11),
  ],
  "pentakill-kayle": [
    set("主C", "kayle", ["鬼索的狂暴之刃", "寶石手套", "巨人殺手"], 150, 34),
    set("主C", "kayle", ["鬼索的狂暴之刃", "精進之矛", "死亡之帽"], 42, 12),
    set("主坦", "mordekaiser", tankGarg, 110, 22),
    set("副C", "karthus", apBurn, 80, 14),
  ],
  "illbeats-draven": [
    set("主C", "draven", ["無盡之刃", "嗜血者", "巨人殺手"], 120, 22),
    set("主坦", "braum", tank, 95, 16),
    set("副C", "varus", ad, 58, 9),
  ],
  "heart-yone": [
    set("主C", "yone", bruiser, 130, 22),
    set("主坦", "ksante", tank, 100, 15),
    set("副C", "aphelios", adRage, 70, 11),
  ],
  "truedmg-yasuo": [
    set("主C", "yasuo", adSustain, 110, 17),
    set("主坦", "braum", tank, 90, 13),
    set("副C", "senna", ["無盡之刃", "最後耳語", "正義手套"], 64, 9),
  ],
  "classical-jhin": [
    set("主C", "jhin", ad, 100, 16),
    set("主坦", "thresh", tankGarg, 84, 12),
    set("副C", "samira", ["無盡之刃", "嗜血者", "正義手套"], 55, 8),
  ],
  "gufeng-leesin": [
    set("主C", "leesin", bruiser, 80, 11),
    set("主坦", "braum", tank, 70, 9),
    set("副C", "xayah", ad, 48, 7),
  ],
  "beach-syndra": [
    set("主C", "syndra", apMana, 90, 12),
    set("主坦", "zac", tank, 76, 9),
    set("副C", "ashe", adRage, 40, 6),
  ],
  "hyper-teemo": [
    set("主C", "teemo", ap, 70, 9),
    set("主坦", "braum", tank, 60, 7),
    set("副C", "tristana", ad, 44, 6),
  ],
  "indie-seraphine": [
    set("主C", "seraphine", apMana, 22, 7),
    set("主坦", "galio", tank, 18, 5),
    set("副C", "tristana", ad, 16, 4),
  ],
  "edm-vi": [
    set("主C", "vi", bruiser, 34, 7),
    set("主坦", "braum", tank, 28, 5),
    set("副C", "draven", ["無盡之刃", "嗜血者", "巨人殺手"], 24, 4),
  ],
  "rb-mel": [
    set("主C", "mel", ap, 90, 20),
    set("主C", "mel", ["死亡之帽", "寶石手套", "海克斯科技槍刃"], 48, 9),
    set("主坦", "rell", tankGarg, 80, 16),
    set("副C", "samira", adSustain, 60, 11),
  ],
  "mariachi-nidalee": [
    set("主C", "nidalee", ap, 8, 3),
    set("主坦", "braum", tank, 7, 2),
    set("副C", "ashe", ad, 6, 2),
  ],
};
