import {
  AUGMENT_ICON,
  ITEM_ICON,
  TRAIT_ICON,
  activeTraits,
  unitById,
  toClusterTraits,
  type PlacedUnit,
} from "../src/domain/catalog";
import { ITEM_SETS } from "./item-sets";
import { clusterBoard } from "../src/domain/cluster";
import {
  FORMULA_TEXT,
  SERVER_CALLOUT_GAP,
  SERVER_CALLOUT_MIN_GAMES,
  SHRINK_PRIOR_GAMES,
  STEAL_ABOVE_SD,
  STEAL_MAX_PICK_RATE,
  STEAL_MIN_GAMES,
  patternFrom,
} from "../src/domain/score";
import type {
  AugmentCategory,
  BoardUnit,
  CompRecord,
  Dataset,
  ItemSet,
  ServerId,
  ServerStats,
} from "../src/domain/types";

export const SAMPLE_GENERATED_AT = "2026-12-03T10:00:00.000Z";

const OBSERVED: Record<ServerId, number> = {
  TW2: 8400,
  KR: 10200,
  NA1: 7200,
};

interface AuthoredAugment {
  name: string;
  category: AugmentCategory;
  rate: number;
}

interface AuthoredTransition {
  stage: "前期" | "中期";
  level: string;
  note: string;
  units: PlacedUnit[];
}

interface AuthoredComp {
  id: string;
  carryId: string;
  signature: Omit<CompRecord["signature"], "icon">;
  servers: Record<ServerId, ServerStats>;
  board: PlacedUnit[];
  carryItems: { name: string; rate: number }[];
  augments: AuthoredAugment[];
  transitions: AuthoredTransition[];
  commitNote: string;
}

function stats(
  games: number,
  wins: number,
  top4: number,
  averagePlacement: number,
  uniquePlayers: number,
): ServerStats {
  return {
    games,
    wins,
    top4,
    placementSum: Math.round(averagePlacement * games),
    uniquePlayers,
  };
}

function resolveItemSets(compId: string): ItemSet[] {
  const rows = ITEM_SETS[compId];
  if (!rows) throw new Error(`缺少出裝套裝：${compId}`);
  return rows.map((row) => ({
    role: row.role,
    unitId: row.unitId,
    games: row.games,
    wins: row.wins,
    items: row.items.map((name) => {
      const file = ITEM_ICON[name];
      if (!file) throw new Error(`沒有官方裝備圖：${name}`);
      return { name, icon: `items/${file}` };
    }),
  }));
}

function placed(id: string, stars: number, items: string[] = []): PlacedUnit {
  return { id, stars, items };
}

function present(unit: PlacedUnit, stance?: Record<string, [number, number]>): BoardUnit {
  const def = unitById(unit.id);
  const at = stance?.[unit.id];
  if (stance && !at) throw new Error(`缺少推薦擺位：${unit.id}`);
  return {
    id: def.id,
    name: def.name,
    cost: def.cost,
    stars: unit.stars,
    items: unit.items ?? [],
    icon: `champions/${def.portrait}`,
    row: at ? at[0] : null,
    col: at ? at[1] : null,
  };
}

/** Recommended hexes. Row 0 is the front, toward the enemy. Not from match data. */
const STANCE: Record<string, Record<string, [number, number]>> = {
  "spark-jinx": { elise: [0, 1], shyvana: [0, 4], yunara: [1, 0], annie: [1, 2], lux: [1, 5], aurora: [2, 3], senna: [3, 4], jinx: [3, 6] },
  "encore-jinx": { renekton: [0, 2], galio: [0, 4], braum: [1, 1], lucian: [2, 0], tristana: [2, 2], lulu: [3, 1], senna: [3, 3], jinx: [3, 6] },
  "kda-ahri": { gragas: [0, 1], leona: [0, 4], lillia: [1, 0], neeko: [1, 2], evelynn: [2, 4], kaisa: [2, 6], lulu: [3, 2], ahri: [3, 5] },
  "rock-vayne": { olaf: [0, 1], camille: [0, 3], swain: [0, 5], pyke: [1, 2], locke: [1, 4], varus: [2, 1], lulu: [3, 2], vayne: [3, 6] },
  "pentakill-kayle": { gnar: [0, 1], olaf: [0, 3], mordekaiser: [0, 5], yorick: [1, 2], viego: [1, 4], karthus: [2, 1], lulu: [3, 3], kayle: [3, 6] },
  "illbeats-draven": { illaoi: [0, 2], braum: [0, 4], olaf: [1, 1], camille: [1, 5], varus: [2, 2], yuumi: [2, 4], lulu: [3, 1], draven: [3, 5] },
  "heart-yone": { sett: [0, 2], ksante: [0, 4], braum: [1, 1], kayn: [1, 5], ezreal: [2, 2], lulu: [3, 1], yone: [3, 4], aphelios: [3, 6] },
  "truedmg-yasuo": { taric: [0, 2], braum: [0, 4], kennen: [1, 1], ekko: [1, 3], qiyana: [2, 5], lulu: [3, 2], senna: [3, 4], yasuo: [3, 6] },
  "classical-jhin": { nasus: [0, 2], thresh: [0, 4], katarina: [1, 1], renata: [1, 3], samira: [1, 5], vladimir: [2, 6], lulu: [3, 2], jhin: [3, 5] },
  "gufeng-leesin": { illaoi: [0, 2], braum: [0, 4], taric: [1, 1], renekton: [1, 5], wukong: [2, 2], xayah: [2, 4], janna: [3, 1], leesin: [3, 5] },
  "beach-syndra": { taric: [0, 1], renekton: [0, 3], zac: [0, 5], zoe: [1, 2], graves: [1, 4], ashe: [2, 1], lulu: [3, 3], syndra: [3, 5] },
  "hyper-teemo": { illaoi: [0, 2], braum: [0, 4], taric: [1, 1], kobuko: [1, 3], ziggs: [2, 2], lulu: [2, 4], tristana: [3, 2], teemo: [3, 5] },
  "indie-seraphine": { elise: [0, 2], taric: [0, 4], galio: [1, 3], annie: [2, 1], lux: [2, 3], lulu: [3, 1], tristana: [3, 3], seraphine: [3, 5] },
  "edm-vi": { illaoi: [0, 2], braum: [0, 4], taric: [1, 1], jax: [1, 3], yuumi: [2, 5], lulu: [3, 2], draven: [3, 4], vi: [3, 6] },
  "rb-mel": { alistar: [0, 2], nasus: [0, 4], rell: [1, 3], katarina: [2, 1], renata: [2, 3], samira: [2, 5], thresh: [3, 1], mel: [3, 5] },
  "mariachi-nidalee": { sett: [0, 2], taric: [0, 4], braum: [1, 1], zoe: [1, 3], ashe: [2, 2], lulu: [2, 4], leona: [3, 2], nidalee: [3, 5] },
};

const COMPS: AuthoredComp[] = [
  {
    id: "spark-jinx",
    carryId: "jinx",
    signature: {
      type: "trait",
      id: "ionic",
      name: "Ionic Spark",
      exclusive: false,
      blurb: "標記用離子火花。同一隻吉茵珂絲的另一條線看專屬符文，不是這條。",
    },
    servers: {
      TW2: stats(320, 51, 176, 3.92, 214),
      KR: stats(390, 94, 257, 3.4, 248),
      NA1: stats(210, 34, 116, 3.96, 142),
    },
    board: [
      placed("elise", 2),
      placed("yunara", 2),
      placed("annie", 2),
      placed("lux", 2),
      placed("shyvana", 2),
      placed("aurora", 2),
      placed("jinx", 2, ["無盡之刃", "最後耳語", "巨人殺手"]),
      placed("senna", 2),
    ],
    carryItems: [
      { name: "無盡之刃", rate: 0.64 },
      { name: "最後耳語", rate: 0.57 },
      { name: "巨人殺手", rate: 0.44 },
      { name: "鬼索的狂暴之刃", rate: 0.31 },
      { name: "死神之刃", rate: 0.22 },
      { name: "嗜血者", rate: 0.16 },
    ],
    augments: [
      { name: "思緒清晰", category: "經濟", rate: 0.27 },
      { name: "升級！", category: "經濟", rate: 0.22 },
      { name: "狂戰士II", category: "戰力", rate: 0.19 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "四隻離子火花都是一、二費，前排伊莉絲，後面三隻正常打牌。",
        units: [placed("elise", 2), placed("yunara", 2), placed("annie", 2), placed("lux", 1)],
      },
      {
        stage: "中期",
        level: "等級 6",
        note: "先把羈絆推到 5，吉茵珂絲有一件輸出裝再找希瓦娜。歐羅拉可以晚一點。",
        units: [
          placed("elise", 2),
          placed("yunara", 2),
          placed("annie", 2),
          placed("lux", 2),
          placed("shyvana", 1),
          placed("jinx", 1),
        ],
      },
    ],
    commitNote:
      "離子火花到 5 才穩定送禮物，7 才有階段獎勵。吉茵珂絲要吃滿三件物理裝才是大咖，前排用伊莉絲和希瓦娜拖到第二波禮物。沒有第三件輸出裝，或羈絆停在 3，就不要把經濟全部壓進去。",
  },
  {
    id: "encore-jinx",
    carryId: "jinx",
    signature: {
      type: "augment",
      id: "DA_19_HitmakerCrown",
      name: "金曲製造機之冠",
      exclusive: true,
      blurb:
        "Data Dragon 裡沒有吉茵珂絲專屬的英雄符文。這條示範線用官方的「金曲製造機之冠」：它直接給金曲製造機徽章、無盡之刃和姍娜，沒有這顆就不轉成這盤。標記是符文，不是羈絆。",
    },
    servers: {
      TW2: stats(130, 26, 84, 3.42, 96),
      KR: stats(160, 30, 99, 3.55, 118),
      NA1: stats(110, 22, 71, 3.4, 84),
    },
    board: [
      placed("renekton", 2),
      placed("galio", 2),
      placed("lucian", 2),
      placed("tristana", 2),
      placed("senna", 2),
      placed("jinx", 2, ["鬼索的狂暴之刃", "無盡之刃", "最後耳語"]),
      placed("lulu", 2),
      placed("braum", 2),
    ],
    carryItems: [
      { name: "鬼索的狂暴之刃", rate: 0.58 },
      { name: "無盡之刃", rate: 0.49 },
      { name: "最後耳語", rate: 0.41 },
      { name: "巨人殺手", rate: 0.33 },
      { name: "海妖之怒", rate: 0.21 },
      { name: "嗜血者", rate: 0.14 },
    ],
    augments: [
      { name: "潘朵拉的道具", category: "裝備", rate: 0.24 },
      { name: "儲蓄帳戶", category: "經濟", rate: 0.18 },
      { name: "更致命之刃", category: "戰力", rate: 0.21 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "路西恩、崔絲塔娜、露璐、加里歐都是正常的二、三費，主打星和超流行先轉起來。",
        units: [placed("lucian", 2), placed("tristana", 2), placed("lulu", 2), placed("galio", 1)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "專屬符文已經在手上，再補姍娜，讓吉茵珂絲成為兩名大咖之一。符文沒來就不要為了這條賣離子火花。",
        units: [
          placed("lucian", 2),
          placed("tristana", 2),
          placed("lulu", 2),
          placed("galio", 2),
          placed("senna", 1),
          placed("jinx", 1),
        ],
      },
    ],
    commitNote:
      "這條線的前提是拿到官方符文「金曲製造機之冠」。成型看金曲製造機 4，路西恩、崔絲塔娜、姍娜都是這個羈絆的本職。符文沒來，就繼續打 Ionic Spark，不要為了一個名字硬轉。",
  },
  {
    id: "kda-ahri",
    carryId: "ahri",
    signature: {
      type: "trait",
      id: "kda",
      name: "K/DA",
      exclusive: false,
      blurb: "K/DA 用星級合計開歌，不是用頭數。七隻二星大約落在 13 這段。",
    },
    servers: {
      TW2: stats(220, 40, 136, 3.64, 156),
      KR: stats(250, 42, 148, 3.76, 170),
      NA1: stats(160, 30, 98, 3.68, 112),
    },
    board: [
      placed("lillia", 2),
      placed("neeko", 2),
      placed("gragas", 2),
      placed("evelynn", 2),
      placed("kaisa", 2),
      placed("ahri", 2, ["死亡之帽", "寶石手套", "精進之矛"]),
      placed("leona", 2),
      placed("lulu", 2),
    ],
    carryItems: [
      { name: "死亡之帽", rate: 0.61 },
      { name: "寶石手套", rate: 0.52 },
      { name: "精進之矛", rate: 0.47 },
      { name: "大天使之杖", rate: 0.28 },
      { name: "藍霸符", rate: 0.24 },
      { name: "海克斯科技槍刃", rate: 0.13 },
    ],
    augments: [
      { name: "值得等待", category: "經濟", rate: 0.16 },
      { name: "星界之心", category: "戰力", rate: 0.23 },
      { name: "治療靈球 I", category: "戰力", rate: 0.17 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "莉莉亞、妮可、古拉格斯都是 K/DA 的一、二費，星級先疊起來。",
        units: [placed("lillia", 2), placed("neeko", 2), placed("gragas", 2), placed("lulu", 2)],
      },
      {
        stage: "中期",
        level: "等級 6",
        note: "伊芙琳和凱莎把星級推進 7 以上。阿璃一件法強裝就可以先上，雷歐娜晚一點補。",
        units: [
          placed("lillia", 2),
          placed("neeko", 2),
          placed("gragas", 2),
          placed("evelynn", 2),
          placed("kaisa", 1),
          placed("ahri", 1),
        ],
      },
    ],
    commitNote:
      "K/DA 看的是星級合計，不是單純站滿。這份成型是七隻二星，歌曲開到後段。阿璃吃法強和回藍，雷歐娜負責前排。前期不用等五費，莉莉亞和妮可就能開始玩。",
  },
  {
    id: "rock-vayne",
    carryId: "vayne",
    signature: {
      type: "trait",
      id: "rock",
      name: "搖滾樂",
      exclusive: false,
      blurb: "搖滾 7 把地獄偶像推到這條線的上限。",
    },
    servers: {
      TW2: stats(150, 26, 90, 3.72, 108),
      KR: stats(170, 27, 96, 3.88, 120),
      NA1: stats(110, 18, 64, 3.8, 80),
    },
    board: [
      placed("varus", 2),
      placed("olaf", 2),
      placed("camille", 2),
      placed("swain", 2),
      placed("vayne", 2, ["無盡之刃", "最後耳語", "巨人殺手"]),
      placed("locke", 2),
      placed("pyke", 1),
      placed("lulu", 2),
    ],
    carryItems: [
      { name: "無盡之刃", rate: 0.66 },
      { name: "最後耳語", rate: 0.51 },
      { name: "巨人殺手", rate: 0.48 },
      { name: "鬼索的狂暴之刃", rate: 0.27 },
      { name: "死神之刃", rate: 0.19 },
      { name: "正義手套", rate: 0.15 },
    ],
    augments: [
      { name: "究極暴擊", category: "戰力", rate: 0.22 },
      { name: "羽量級 II", category: "戰力", rate: 0.15 },
      { name: "組件自助餐", category: "裝備", rate: 0.2 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "法洛士、歐拉夫、卡蜜兒都是搖滾本體，一、二費就能把 3 羈絆點亮。",
        units: [placed("varus", 2), placed("olaf", 2), placed("camille", 2), placed("lulu", 1)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "斯溫和汎先上，搖滾 5 已經能打。洛克和派克是後面的補強，不是入場券。",
        units: [
          placed("varus", 2),
          placed("olaf", 2),
          placed("camille", 2),
          placed("swain", 2),
          placed("vayne", 1),
          placed("locke", 1),
        ],
      },
    ],
    commitNote:
      "搖滾 7 讓地獄偶像吃滿這條線的成長。汎吃穿甲物理裝，法洛士、歐拉夫、卡蜜兒前期就用得到。沒有看到汎的輸出裝之前，用 5 羈絆過渡就好，不必為了派克把血量打穿。",
  },
  {
    id: "pentakill-kayle",
    carryId: "kayle",
    signature: {
      type: "trait",
      id: "pentakill",
      name: "殺五社",
      exclusive: false,
      blurb: "台服這條的前四率明顯高過韓服，而且兩邊樣本都夠。",
    },
    servers: {
      TW2: stats(140, 28, 91, 3.48, 102),
      KR: stats(160, 22, 86, 4.02, 114),
      NA1: stats(100, 16, 58, 3.84, 74),
    },
    board: [
      placed("gnar", 2),
      placed("olaf", 2),
      placed("karthus", 2),
      placed("viego", 2),
      placed("kayle", 2, ["鬼索的狂暴之刃", "寶石手套", "巨人殺手"]),
      placed("yorick", 2),
      placed("mordekaiser", 1),
      placed("lulu", 2),
    ],
    carryItems: [
      { name: "鬼索的狂暴之刃", rate: 0.63 },
      { name: "寶石手套", rate: 0.46 },
      { name: "巨人殺手", rate: 0.39 },
      { name: "精進之矛", rate: 0.28 },
      { name: "死亡之帽", rate: 0.22 },
      { name: "正義手套", rate: 0.18 },
    ],
    augments: [
      { name: "錢滾錢", category: "經濟", rate: 0.14 },
      { name: "攜帶型打鐵舖", category: "裝備", rate: 0.18 },
      { name: "速度爆發", category: "戰力", rate: 0.21 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "吶兒、歐拉夫、卡爾瑟斯是五殺的一、二費，3 羈絆就可以先打。",
        units: [placed("gnar", 2), placed("olaf", 2), placed("karthus", 2), placed("lulu", 2)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "維爾戈和凱爾把羈絆推到 5。約瑞科和魔鬥凱薩是上限，不是現在必須有的牌。",
        units: [
          placed("gnar", 2),
          placed("olaf", 2),
          placed("karthus", 2),
          placed("viego", 2),
          placed("kayle", 1),
          placed("lulu", 2),
        ],
      },
    ],
    commitNote:
      "五殺搖滾 7 有處刑，也有鬼。凱爾靠攻速和法強疊層，前期吶兒、歐拉夫、卡爾瑟斯就能運作。魔鬥凱薩是最後的前排；沒有他，5 羈絆已經是一盤完整的牌，不必空等。",
  },
  {
    id: "illbeats-draven",
    carryId: "draven",
    signature: {
      type: "trait",
      id: "illbeats",
      name: "IllBeats",
      exclusive: false,
      blurb: "病拍 4 是主標記。搖滾 3 是這份成型順便帶上的前排輸出。",
    },
    servers: {
      TW2: stats(100, 16, 58, 3.9, 74),
      KR: stats(120, 17, 66, 4.02, 86),
      NA1: stats(80, 12, 45, 3.96, 60),
    },
    board: [
      placed("illaoi", 2),
      placed("braum", 2),
      placed("draven", 2, ["無盡之刃", "嗜血者", "巨人殺手"]),
      placed("yuumi", 2),
      placed("olaf", 2),
      placed("varus", 2),
      placed("camille", 2),
      placed("lulu", 2),
    ],
    carryItems: [
      { name: "無盡之刃", rate: 0.57 },
      { name: "嗜血者", rate: 0.48 },
      { name: "巨人殺手", rate: 0.36 },
      { name: "泰坦的決意", rate: 0.29 },
      { name: "死神之刃", rate: 0.18 },
      { name: "最後耳語", rate: 0.16 },
    ],
    augments: [
      { name: "投資策略", category: "經濟", rate: 0.19 },
      { name: "免費招待", category: "經濟", rate: 0.12 },
      { name: "最後一搏", category: "戰力", rate: 0.16 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 5",
        note: "伊羅旖是病拍的二費。法洛士、歐拉夫、卡蜜兒把搖滾 3 點亮，前期就有一盤能打的牌。",
        units: [placed("illaoi", 2), placed("varus", 2), placed("olaf", 2), placed("camille", 2)],
      },
      {
        stage: "中期",
        level: "等級 6",
        note: "布郎姆和達瑞文一到，病拍 3 就成型。悠咪是四費，有再補。",
        units: [
          placed("illaoi", 2),
          placed("braum", 2),
          placed("draven", 1),
          placed("varus", 2),
          placed("olaf", 2),
          placed("camille", 2),
        ],
      },
    ],
    commitNote:
      "病拍滿層後混音會分給全隊，達瑞文吃物理輸出裝。伊羅旖是這條前期唯一的低費病拍，布郎姆和達瑞文三費開始才像一盤牌。搖滾 3 用來補前排，標記仍然是病拍。",
  },
  {
    id: "heart-yone",
    carryId: "yone",
    signature: {
      type: "trait",
      id: "heart",
      name: "心鋼之聲",
      exclusive: false,
      blurb: "心之鋼 5 要選偏向。這條在示範裡強度只是中段。",
    },
    servers: {
      TW2: stats(120, 16, 62, 4.18, 88),
      KR: stats(150, 19, 75, 4.24, 104),
      NA1: stats(90, 12, 46, 4.2, 66),
    },
    board: [
      placed("kayn", 2),
      placed("sett", 2),
      placed("ezreal", 2),
      placed("ksante", 2),
      placed("yone", 2, ["無盡之刃", "泰坦的決意", "嗜血者"]),
      placed("aphelios", 1),
      placed("lulu", 2),
      placed("braum", 2),
    ],
    carryItems: [
      { name: "無盡之刃", rate: 0.52 },
      { name: "泰坦的決意", rate: 0.49 },
      { name: "嗜血者", rate: 0.44 },
      { name: "正義手套", rate: 0.26 },
      { name: "巨人殺手", rate: 0.21 },
      { name: "石像鬼磐核", rate: 0.14 },
    ],
    augments: [
      { name: "精打細算", category: "經濟", rate: 0.15 },
      { name: "越戰越強", category: "戰力", rate: 0.18 },
      { name: "集中火力", category: "戰力", rate: 0.16 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "賽特、慨影、伊澤瑞爾都是心之鋼的低費，1 羈絆的團隊加成就可以先掛著。",
        units: [placed("sett", 2), placed("kayn", 2), placed("ezreal", 2), placed("lulu", 2)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "卡桑帝和犽凝讓心之鋼跨過 5。亞菲利歐是五費，有再上。",
        units: [
          placed("sett", 2),
          placed("kayn", 2),
          placed("ezreal", 2),
          placed("ksante", 2),
          placed("yone", 1),
          placed("braum", 2),
        ],
      },
    ],
    commitNote:
      "心之鋼 5 要選一次偏向，犽凝是四費主C，吃續航和攻擊。前期賽特、慨影、伊澤瑞爾就能把羈絆掛上。示範數據裡它不是冷門，但也沒有強到要搶，按自己的裝和牌庫決定。",
  },
  {
    id: "truedmg-yasuo",
    carryId: "yasuo",
    signature: {
      type: "trait",
      id: "truedmg",
      name: "True Damage",
      exclusive: false,
      blurb: "三個伺服器的前四率差距都在 8 個百分點以內，所以不標強勢。",
    },
    servers: {
      TW2: stats(110, 14, 58, 4.16, 80),
      KR: stats(130, 16, 64, 4.28, 92),
      NA1: stats(90, 12, 46, 4.22, 64),
    },
    board: [
      placed("kennen", 2),
      placed("qiyana", 2),
      placed("ekko", 2),
      placed("senna", 2),
      placed("yasuo", 2, ["無盡之刃", "泰坦的決意", "嗜血者"]),
      placed("taric", 2),
      placed("braum", 2),
      placed("lulu", 2),
    ],
    carryItems: [
      { name: "無盡之刃", rate: 0.48 },
      { name: "泰坦的決意", rate: 0.46 },
      { name: "嗜血者", rate: 0.41 },
      { name: "正義手套", rate: 0.24 },
      { name: "巨人殺手", rate: 0.19 },
      { name: "最後耳語", rate: 0.12 },
    ],
    augments: [
      { name: "嗜血狂怒", category: "戰力", rate: 0.2 },
      { name: "玻璃大砲", category: "戰力", rate: 0.13 },
      { name: "多元投資組合", category: "經濟", rate: 0.11 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 5",
        note: "凱能、姬亞娜再加三費艾克，真實傷害 3 就成立。塔里克站前面。",
        units: [placed("kennen", 2), placed("qiyana", 2), placed("ekko", 1), placed("taric", 2)],
      },
      {
        stage: "中期",
        level: "等級 6",
        note: "艾克一上，真實傷害 3 成立。犽宿和姍娜是四費和三費的主輸出，不必同時三星。",
        units: [
          placed("kennen", 2),
          placed("qiyana", 2),
          placed("ekko", 2),
          placed("senna", 1),
          placed("yasuo", 1),
          placed("braum", 1),
        ],
      },
    ],
    commitNote:
      "真實傷害 5 會分 A 面和 B 面累積獎勵，犽宿吃續航物理裝。凱能、姬亞娜前期就能玩，艾克是三費的轉折。三個伺服器的前四率沒有差到要特別標哪一區。",
  },
  {
    id: "classical-jhin",
    carryId: "jhin",
    signature: {
      type: "trait",
      id: "classical",
      name: "古典樂",
      exclusive: false,
      blurb: "古典樂 6 是上限。七個人裡有五費，但前期四隻低費就已經能打。",
    },
    servers: {
      TW2: stats(100, 13, 50, 4.28, 72),
      KR: stats(120, 14, 56, 4.4, 84),
      NA1: stats(80, 10, 38, 4.36, 58),
    },
    board: [
      placed("katarina", 2),
      placed("nasus", 2),
      placed("renata", 2),
      placed("samira", 2),
      placed("jhin", 2, ["無盡之刃", "最後耳語", "巨人殺手"]),
      placed("thresh", 2),
      placed("vladimir", 1),
      placed("lulu", 2),
    ],
    carryItems: [
      { name: "無盡之刃", rate: 0.6 },
      { name: "最後耳語", rate: 0.55 },
      { name: "巨人殺手", rate: 0.34 },
      { name: "鬼索的狂暴之刃", rate: 0.22 },
      { name: "死神之刃", rate: 0.17 },
      { name: "正義手套", rate: 0.11 },
    ],
    augments: [
      { name: "頂裝", category: "裝備", rate: 0.17 },
      { name: "精準射擊", category: "戰力", rate: 0.19 },
      { name: "致命節奏", category: "戰力", rate: 0.15 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "卡特蓮娜、納瑟斯、睿娜妲、煞蜜拉全是一、二費古典樂，4 羈絆直接成立。",
        units: [placed("katarina", 2), placed("nasus", 2), placed("renata", 2), placed("samira", 2)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "燼和瑟雷西把古典樂推過 6。弗拉迪米爾是加分，不是現在要找的牌。",
        units: [
          placed("katarina", 2),
          placed("nasus", 2),
          placed("renata", 2),
          placed("samira", 2),
          placed("jhin", 1),
          placed("thresh", 1),
        ],
      },
    ],
    commitNote:
      "古典樂靠魅惑疊傷害，燼吃穿甲。前期四隻低費就能把 4 羈絆打完，不是空等四費。弗拉迪米爾讓上限更高，但沒有他，燼加瑟雷西已經是一盤可以停的牌。",
  },
  {
    id: "gufeng-leesin",
    carryId: "leesin",
    signature: {
      type: "trait",
      id: "gufeng",
      name: "古風",
      exclusive: false,
      blurb: "古風沒有一、二費。前期要用別的低費羈絆運營，看到四費再轉。",
    },
    servers: {
      TW2: stats(70, 8, 32, 4.48, 52),
      KR: stats(90, 9, 38, 4.6, 64),
      NA1: stats(55, 6, 24, 4.52, 40),
    },
    board: [
      placed("wukong", 2),
      placed("xayah", 2),
      placed("janna", 1),
      placed("leesin", 2, ["泰坦的決意", "嗜血者", "正義手套"]),
      placed("braum", 2),
      placed("illaoi", 2),
      placed("taric", 2),
      placed("renekton", 2),
    ],
    carryItems: [
      { name: "泰坦的決意", rate: 0.51 },
      { name: "嗜血者", rate: 0.42 },
      { name: "正義手套", rate: 0.33 },
      { name: "無盡之刃", rate: 0.27 },
      { name: "石像鬼磐核", rate: 0.18 },
      { name: "海克斯科技槍刃", rate: 0.12 },
    ],
    augments: [
      { name: "專打後期", category: "經濟", rate: 0.18 },
      { name: "堅決投資者", category: "經濟", rate: 0.12 },
      { name: "雙倍裝備", category: "裝備", rate: 0.16 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "古風沒有低費，所以前期打超流行：希格斯、露璐、崔絲塔娜都是本職。",
        units: [placed("ziggs", 2), placed("lulu", 2), placed("tristana", 2), placed("illaoi", 1)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "看到悟空和剎雅再留李星的位子。珍娜是五費，沒有也不用拆掉超流行。",
        units: [
          placed("ziggs", 2),
          placed("lulu", 2),
          placed("tristana", 2),
          placed("wukong", 1),
          placed("xayah", 1),
          placed("leesin", 1),
        ],
      },
    ],
    commitNote:
      "古風四個人裡有兩隻五費，成本很高，示範裡的成績也付不起這個價。前期用超流行正常運營，悟空和剎雅連續出現再考慮李星。這是推薦過渡，不是從對局時間軸算出來的。",
  },
  {
    id: "beach-syndra",
    carryId: "syndra",
    signature: {
      type: "trait",
      id: "beach",
      name: "海灘流行樂",
      exclusive: false,
      blurb: "美服前四率高出一截，但該服樣本不到 80 場，所以不標成強勢。",
    },
    servers: {
      TW2: stats(90, 8, 36, 4.62, 66),
      KR: stats(100, 8, 38, 4.74, 72),
      NA1: stats(40, 5, 20, 4.35, 32),
    },
    board: [
      placed("taric", 2),
      placed("zoe", 2),
      placed("ashe", 2),
      placed("renekton", 2),
      placed("syndra", 2, ["死亡之帽", "寶石手套", "大天使之杖"]),
      placed("graves", 2),
      placed("zac", 1),
      placed("lulu", 2),
    ],
    carryItems: [
      { name: "死亡之帽", rate: 0.58 },
      { name: "寶石手套", rate: 0.44 },
      { name: "大天使之杖", rate: 0.36 },
      { name: "藍霸符", rate: 0.27 },
      { name: "精進之矛", rate: 0.21 },
      { name: "黑魔禁書", rate: 0.14 },
    ],
    augments: [
      { name: "意外之財", category: "經濟", rate: 0.14 },
      { name: "裝備升級", category: "裝備", rate: 0.15 },
      { name: "祕法爆發", category: "戰力", rate: 0.18 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "塔里克、柔依、艾希、雷尼克頓都是海灘流行的一、二費，3 羈絆直接有樂器。",
        units: [placed("taric", 2), placed("zoe", 2), placed("ashe", 2), placed("renekton", 1)],
      },
      {
        stage: "中期",
        level: "等級 6",
        note: "星朵拉是三費主C。葛雷夫和札克是四費，用來把樂器加到兩件，不是前期牌。",
        units: [
          placed("taric", 2),
          placed("zoe", 2),
          placed("ashe", 2),
          placed("renekton", 2),
          placed("syndra", 2),
          placed("graves", 1),
        ],
      },
    ],
    commitNote:
      "海灘流行 7 會放到兩件樂器，星朵拉吃法強。塔里克、柔依、艾希、雷尼克頓前期就在，不必等四費才開始。美服的前四率看起來高一截，但那邊不到 80 場，先不當成伺服器強勢。",
  },
  {
    id: "hyper-teemo",
    carryId: "teemo",
    signature: {
      type: "trait",
      id: "hyper",
      name: "超流行",
      exclusive: false,
      blurb: "超流行的低費很完整。提摩是五費才把羈絆補滿，目前示範成績偏弱。",
    },
    servers: {
      TW2: stats(64, 6, 26, 4.58, 48),
      KR: stats(70, 6, 26, 4.7, 52),
      NA1: stats(48, 5, 19, 4.64, 36),
    },
    board: [
      placed("kobuko", 2),
      placed("ziggs", 2),
      placed("lulu", 2),
      placed("tristana", 2),
      placed("teemo", 2, ["死亡之帽", "寶石手套", "精進之矛"]),
      placed("braum", 2),
      placed("illaoi", 2),
      placed("taric", 2),
    ],
    carryItems: [
      { name: "死亡之帽", rate: 0.54 },
      { name: "寶石手套", rate: 0.47 },
      { name: "精進之矛", rate: 0.33 },
      { name: "藍霸符", rate: 0.26 },
      { name: "大天使之杖", rate: 0.19 },
      { name: "黑魔禁書", rate: 0.11 },
    ],
    augments: [
      { name: "爆炸性成長", category: "經濟", rate: 0.16 },
      { name: "午餐錢", category: "經濟", rate: 0.13 },
      { name: "糖分超載", category: "戰力", rate: 0.2 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "可酷伯、希格斯、露璐、崔絲塔娜都是超流行本體，4 羈絆前期就能玩。",
        units: [placed("kobuko", 2), placed("ziggs", 2), placed("lulu", 2), placed("tristana", 2)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "病拍兩隻補前排。提摩是五費，沒自然到就用崔絲塔娜當輸出，不要為了五費倒光利息。",
        units: [
          placed("kobuko", 2),
          placed("ziggs", 2),
          placed("lulu", 2),
          placed("tristana", 2),
          placed("illaoi", 2),
          placed("braum", 1),
        ],
      },
    ],
    commitNote:
      "超流行靠熱鬧值滾獎勵，低費四隻就能把大部分羈絆打完。提摩是五費才補滿，示範數據裡整條偏弱，先當認識用，不要因為名字好看就全投入。",
  },
  {
    id: "indie-seraphine",
    carryId: "seraphine",
    signature: {
      type: "trait",
      id: "indie",
      name: "硬地音樂",
      exclusive: false,
      blurb: "只有三十多場。全部篩選會把綜合分向平均拉，避免這種幸運樣本直接進 S。",
    },
    servers: {
      TW2: stats(12, 2, 7, 3.55, 10),
      KR: stats(12, 3, 7, 3.45, 9),
      NA1: stats(12, 2, 7, 3.6, 8),
    },
    board: [
      placed("seraphine", 3, ["死亡之帽", "藍霸符", "寶石手套"]),
      placed("elise", 3),
      placed("taric", 3),
      placed("lulu", 3),
      placed("tristana", 2),
      placed("annie", 2),
      placed("lux", 2),
      placed("galio", 2),
    ],
    carryItems: [
      { name: "死亡之帽", rate: 0.42 },
      { name: "藍霸符", rate: 0.36 },
      { name: "寶石手套", rate: 0.31 },
      { name: "大天使之杖", rate: 0.22 },
      { name: "精進之矛", rate: 0.17 },
      { name: "黑魔禁書", rate: 0.08 },
    ],
    augments: [
      { name: "早期教育", category: "經濟", rate: 0.28 },
      { name: "私房錢", category: "經濟", rate: 0.19 },
      { name: "增幅之力", category: "戰力", rate: 0.17 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "瑟菈紛自己就是二費。旁邊用伊莉絲、安妮、拉克絲先把離子火花點到 3，牌是正常低費。",
        units: [placed("seraphine", 2), placed("elise", 2), placed("annie", 2), placed("lux", 1)],
      },
      {
        stage: "中期",
        level: "等級 6",
        note: "她發下來的三星低費可以留，但不要為了獨立把一盤已經能打的離子火花拆掉。",
        units: [
          placed("seraphine", 2),
          placed("elise", 2),
          placed("annie", 2),
          placed("lux", 2),
          placed("lulu", 2),
          placed("tristana", 2),
        ],
      },
    ],
    commitNote:
      "獨立瑟菈紛在這三十多場裡看起來很亮，那正是小樣本會騙人的地方。全部篩選會把綜合分向平均拉一點，所以她不會因為這幾場就進 S。標記是樣本不足，不要把她當已驗證的主線。",
  },
  {
    id: "edm-vi",
    carryId: "vi",
    signature: {
      type: "trait",
      id: "edm",
      name: "電子舞曲",
      exclusive: false,
      blurb: "電音只有兩個人，菲艾又是五費，所以出場率很低。適合放在偷分區看，不是大眾牌。",
    },
    servers: {
      TW2: stats(18, 3, 11, 3.7, 9),
      KR: stats(24, 3, 14, 3.78, 11),
      NA1: stats(16, 2, 9, 3.74, 8),
    },
    board: [
      placed("jax", 2),
      placed("vi", 2, ["泰坦的決意", "嗜血者", "無盡之刃"]),
      placed("illaoi", 2),
      placed("braum", 2),
      placed("draven", 2),
      placed("yuumi", 1),
      placed("taric", 2),
      placed("lulu", 2),
    ],
    carryItems: [
      { name: "泰坦的決意", rate: 0.55 },
      { name: "嗜血者", rate: 0.46 },
      { name: "無盡之刃", rate: 0.34 },
      { name: "石像鬼磐核", rate: 0.28 },
      { name: "正義手套", rate: 0.19 },
      { name: "巨人殺手", rate: 0.12 },
    ],
    augments: [
      { name: "組件組合包", category: "裝備", rate: 0.22 },
      { name: "泰坦之武", category: "戰力", rate: 0.19 },
      { name: "最後一搏", category: "戰力", rate: 0.17 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 5",
        note: "電音前期只有二費賈克斯。伊羅旖和布郎姆先把病拍 2 打起來，當菲艾來之前的前排。",
        units: [placed("jax", 2), placed("illaoi", 2), placed("braum", 1), placed("lulu", 2)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "布郎姆和達瑞文把病拍補上，當菲艾來之前的輸出。菲艾沒來就不要把病拍拆掉硬等。",
        units: [
          placed("jax", 2),
          placed("illaoi", 2),
          placed("braum", 2),
          placed("draven", 2),
          placed("lulu", 2),
          placed("taric", 2),
        ],
      },
    ],
    commitNote:
      "電音只有賈克斯和菲艾，菲艾又是五費，出場率自然低。賈克斯二費就能先掛著，前排用病拍。示範裡前四率不差，但不重複玩家很少，當偷分觀察，不要當大家都在玩的牌。",
  },
  {
    id: "rb-mel",
    carryId: "mel",
    signature: {
      type: "trait",
      id: "rb",
      name: "R&B",
      exclusive: false,
      blurb: "梅爾和銳兒連結之後才是這條。出場率仍低於 1%，樣本超過 100 場。",
    },
    servers: {
      TW2: stats(70, 13, 43, 3.66, 52),
      KR: stats(86, 14, 50, 3.78, 60),
      NA1: stats(60, 11, 36, 3.7, 44),
    },
    board: [
      placed("katarina", 2),
      placed("nasus", 2),
      placed("renata", 2),
      placed("samira", 2),
      placed("thresh", 2),
      placed("alistar", 2),
      placed("mel", 2, ["死亡之帽", "寶石手套", "精進之矛"]),
      placed("rell", 2),
    ],
    carryItems: [
      { name: "死亡之帽", rate: 0.59 },
      { name: "寶石手套", rate: 0.48 },
      { name: "精進之矛", rate: 0.41 },
      { name: "大天使之杖", rate: 0.25 },
      { name: "藍霸符", rate: 0.2 },
      { name: "海克斯科技槍刃", rate: 0.11 },
    ],
    augments: [
      { name: "避險基金", category: "經濟", rate: 0.13 },
      { name: "連續施法", category: "戰力", rate: 0.18 },
      { name: "魔力祝福", category: "戰力", rate: 0.16 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "R&B 沒有一、二費。前期打古典樂四隻低費，這盤牌本身就能用。",
        units: [placed("katarina", 2), placed("nasus", 2), placed("renata", 2), placed("samira", 2)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "瑟雷西補上古典樂。梅爾或銳兒只來一隻時先不要賣主C，兩隻都到了再把輸出交給梅爾。",
        units: [
          placed("katarina", 2),
          placed("nasus", 2),
          placed("renata", 2),
          placed("samira", 2),
          placed("thresh", 1),
          placed("mel", 1),
        ],
      },
    ],
    commitNote:
      "R&B 兩個人連結之後，梅爾受到的一部分傷害會轉到銳兒。出場率低於 1%，是因為兩隻關鍵牌都貴。前期沒有 R&B 可以玩，就用古典樂的四隻低費正常打牌，兩隻都到了再投入。",
  },
  {
    id: "mariachi-nidalee",
    carryId: "nidalee",
    signature: {
      type: "trait",
      id: "mariachi",
      name: "流浪樂手",
      exclusive: false,
      blurb: "不到 20 場。全部篩選也不會讓她出現，用來確認樣本下限真的有在生效。",
    },
    servers: {
      TW2: stats(4, 2, 3, 2.9, 3),
      KR: stats(5, 2, 4, 3.1, 4),
      NA1: stats(3, 1, 2, 3.2, 2),
    },
    board: [
      placed("nidalee", 2, ["死亡之帽", "寶石手套", "精進之矛"]),
      placed("sett", 2),
      placed("lulu", 2),
      placed("braum", 2),
      placed("taric", 2),
      placed("zoe", 2),
      placed("ashe", 2),
      placed("leona", 1),
    ],
    carryItems: [
      { name: "死亡之帽", rate: 0.5 },
      { name: "寶石手套", rate: 0.33 },
      { name: "精進之矛", rate: 0.25 },
    ],
    augments: [
      { name: "思緒清晰", category: "經濟", rate: 0.25 },
      { name: "潘朵拉的道具", category: "裝備", rate: 0.17 },
      { name: "星界之心", category: "戰力", rate: 0.17 },
    ],
    transitions: [
      {
        stage: "前期",
        level: "等級 4",
        note: "街頭樂只有奈德麗自己。前期先打海灘流行的低費，不要空等五費。",
        units: [placed("taric", 2), placed("zoe", 2), placed("ashe", 2), placed("sett", 2)],
      },
      {
        stage: "中期",
        level: "等級 7",
        note: "奈德麗沒有自然到就繼續海灘流行。她不是一盤牌的入場券。",
        units: [
          placed("taric", 2),
          placed("zoe", 2),
          placed("ashe", 2),
          placed("sett", 2),
          placed("braum", 1),
          placed("lulu", 2),
        ],
      },
    ],
    commitNote:
      "這幾場的名次好看，但樣本不到 20，連全部篩選都不會放上來。留在資料裡，是為了確認下限真的有在擋。",
  },
];

export function buildSampleDataset(generatedAt = SAMPLE_GENERATED_AT): Dataset {
  const comps: CompRecord[] = COMPS.map((authored) => {
    const carry = unitById(authored.carryId);
    const traits = activeTraits(authored.board);
    const clustered = clusterBoard({
      units: authored.board.map((unit) => {
        const def = unitById(unit.id);
        return {
          id: def.id,
          cost: def.cost,
          stars: unit.stars,
          itemCount: unit.items?.length ?? 0,
          traitIds: [...def.traits],
        };
      }),
      traitsActive: toClusterTraits(traits),
      augments: authored.signature.exclusive
        ? [{ id: authored.signature.id, exclusiveTo: authored.carryId }]
        : [],
    });
    if (clustered.carryId !== authored.carryId) {
      throw new Error(`${authored.id} 的主C聚類結果是 ${clustered.carryId}`);
    }
    if (
      clustered.signature.type !== authored.signature.type ||
      clustered.signature.id !== authored.signature.id
    ) {
      throw new Error(
        `${authored.id} 的標記應為 ${authored.signature.type}:${authored.signature.id}，實際是 ${clustered.signature.type}:${clustered.signature.id}`,
      );
    }
    return {
      id: authored.id,
      name: `${authored.signature.name}・${carry.name}`,
      clusterKey: clustered.key,
      carry: { id: carry.id, name: carry.name, icon: `champions/${carry.portrait}` },
      signature: {
        ...authored.signature,
        icon:
          authored.signature.type === "trait"
            ? `traits/${TRAIT_ICON[authored.signature.id]}`
            : `augments/${AUGMENT_ICON[authored.signature.name]}`,
      },
      servers: authored.servers,
      board: authored.board.map((unit) => present(unit, STANCE[authored.id])),
      traits: traits.map((trait) => ({
        id: trait.id,
        name: trait.name,
        count: trait.count,
        countMode: trait.countMode,
        breakpoints: trait.breakpoints,
        unique: trait.unique,
      })),
      carryItems: authored.carryItems,
      itemSets: resolveItemSets(authored.id),
      augments: {
        pattern: patternFrom(authored.augments.map((augment) => augment.category)),
        entries: authored.augments.map((augment) => ({
          ...augment,
          icon: AUGMENT_ICON[augment.name] ? `augments/${AUGMENT_ICON[augment.name]}` : null,
        })),
      },
      transitions: authored.transitions.map((transition) => ({
        stage: transition.stage,
        level: transition.level,
        note: transition.note,
        units: transition.units.map((unit) => present(unit)),
      })),
      commitNote: authored.commitNote,
    };
  });

  return {
    meta: {
      isSample: true,
      disclaimer: "此為示範數據，並非即時對局統計",
      generatedAt,
      source: "sample",
      rankFilter: "DIAMOND+",
      servers: ["TW2", "KR", "NA1"],
      observedGames: OBSERVED,
      patch: {
        label: "19.1c",
        setId: "TFTSet19",
        setName: "稜鏡巡演",
        gameVersion: "TFT Set 19",
        gameVersionUnchanged: true,
        balanceCutoff: "2026-12-08T10:00:00.000Z",
        windowStart: "2026-12-08T10:00:00.000Z",
        windowEnd: null,
        note: "19.1、19.1b 與 19.1c 的 game_version 字串相同。視窗只收這個時間之後的對局，不靠下一號版本才切開。",
      },
      scoring: {
        formula: FORMULA_TEXT,
        shrinkPriorGames: SHRINK_PRIOR_GAMES,
        minGamesDefault: 20,
        serverMinGames: SERVER_CALLOUT_MIN_GAMES,
        serverGap: SERVER_CALLOUT_GAP,
        stealMaxPickRate: STEAL_MAX_PICK_RATE,
        stealMinGames: STEAL_MIN_GAMES,
        stealAboveSd: STEAL_ABOVE_SD,
      },
    },
    comps,
  };
}
