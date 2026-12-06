import type { ClusterTrait } from "./cluster";

export type TraitKind = "band" | "class" | "unique";

export interface TraitDef {
  id: string;
  name: string;
  kind: TraitKind;
  unique: boolean;
  breakpoints: number[];
  countMode: "units" | "stars";
}

export interface UnitDef {
  id: string;
  name: string;
  cost: number;
  traits: string[];
  /** Official Set 19 shop portrait from Data Dragon, tft-champion group. */
  portrait: string;
}

export const TRAITS: Record<string, TraitDef> = {
  ionic: { id: "ionic", name: "Ionic Spark", kind: "band", unique: false, breakpoints: [3, 5, 7, 10], countMode: "units" },
  kda: { id: "kda", name: "K/DA", kind: "band", unique: false, breakpoints: [3, 5, 7, 10, 13, 15], countMode: "stars" },
  beach: { id: "beach", name: "海灘流行樂", kind: "band", unique: false, breakpoints: [3, 5, 7], countMode: "units" },
  classical: { id: "classical", name: "古典樂", kind: "band", unique: false, breakpoints: [2, 4, 6], countMode: "units" },
  edm: { id: "edm", name: "電子舞曲", kind: "band", unique: false, breakpoints: [2], countMode: "units" },
  gufeng: { id: "gufeng", name: "古風", kind: "band", unique: false, breakpoints: [2, 3, 4], countMode: "units" },
  heart: { id: "heart", name: "心鋼之聲", kind: "band", unique: false, breakpoints: [1, 3, 5, 7], countMode: "units" },
  hyper: { id: "hyper", name: "超流行", kind: "band", unique: false, breakpoints: [2, 3, 4, 5], countMode: "units" },
  illbeats: { id: "illbeats", name: "IllBeats", kind: "band", unique: false, breakpoints: [2, 3, 4], countMode: "units" },
  jazz: { id: "jazz", name: "爵士樂", kind: "band", unique: false, breakpoints: [2, 3, 4], countMode: "units" },
  pentakill: { id: "pentakill", name: "殺五社", kind: "band", unique: false, breakpoints: [3, 5, 7], countMode: "units" },
  rb: { id: "rb", name: "R&B", kind: "band", unique: false, breakpoints: [1, 2], countMode: "units" },
  rock: { id: "rock", name: "搖滾樂", kind: "band", unique: false, breakpoints: [3, 4, 5, 7], countMode: "units" },
  truedmg: { id: "truedmg", name: "True Damage", kind: "band", unique: false, breakpoints: [3, 5], countMode: "units" },
  indie: { id: "indie", name: "硬地音樂", kind: "unique", unique: true, breakpoints: [1], countMode: "units" },
  country: { id: "country", name: "鄉村音樂", kind: "unique", unique: true, breakpoints: [1], countMode: "units" },
  mariachi: { id: "mariachi", name: "流浪樂手", kind: "unique", unique: true, breakpoints: [1], countMode: "units" },
  hitmaker: { id: "hitmaker", name: "金曲製造機", kind: "class", unique: false, breakpoints: [2, 4], countMode: "units" },
  frontman: { id: "frontman", name: "主唱", kind: "class", unique: false, breakpoints: [2, 4, 6], countMode: "units" },
};

/** Official Data Dragon trait hexes, tft-trait group, patch 16.23.1. */
export const TRAIT_ICON: Record<string, string> = {
  ionic: "DA_IonicSpark19.png",
  kda: "DA_KDA19.png",
  beach: "DA_OceanSong19.png",
  classical: "DA_Virtuosos19.png",
  edm: "DA_EDM19.png",
  gufeng: "DA_Heavenscale19.png",
  heart: "DA_Heartsteel19.png",
  hyper: "DA_GlitterBomb19.png",
  illbeats: "DA_Illbeats19.png",
  jazz: "DA_Jazz19.png",
  pentakill: "DA_Pentakill19.png",
  rb: "DA_RnB19.png",
  rock: "DA_DemonVision19.png",
  truedmg: "DA_TrueDamage19.png",
  indie: "DA_Seraphine19_IndieTrait.png",
  country: "DA_Alistar19_UniqueTrait.png",
  mariachi: "DA_Nidalee19_UniqueTrait.png",
  hitmaker: "DA_Hitmaker19.png",
  frontman: "DA_Frontman19.png",
};

/** Sample augment names that match a real Set 19 augment, with its official icon. */
export const AUGMENT_ICON: Record<string, string> = {
  "思緒清晰": "DA_ClearMind.png",
  "升級！": "DA_LevelUp.png",
  "潘朵拉的道具": "DA_PandorasItemsI.png",
  "更致命之刃": "DA_DeadlierBlades.png",
  "值得等待": "DA_WorththeWait.png",
  "攜帶型打鐵舖": "DA_PortableForge.png",
  "投資策略": "DA_InvestmentStrategyI.png",
  "集中火力": "DA_FocusedFire.png",
  "玻璃大砲": "DA_GlassCannon_Silver.png",
  "頂裝": "DA_MaxBuild.png",
  "專打後期": "DA_LateGameSpecialist.png",
  "早期教育": "DA_EarlyLearnings.png",
  "私房錢": "DA_Hustler.png",
  "增幅之力": "DA_AugmentedPower.png",
  "避險基金": "DA_HedgeFund.png",
  "金曲製造機之冠": "DA_19_HitmakerCrown.png",
};

/** Official Data Dragon item icons, tft-item group, patch 16.23.1. */
export const ITEM_ICON: Record<string, string> = {
  "無盡之刃": "DA_InfinityEdge.png",
  "最後耳語": "DA_LastWhisper.png",
  "巨人殺手": "DA_GiantSlayer.png",
  "鬼索的狂暴之刃": "DA_GuinsoosRageblade.png",
  "死神之刃": "DA_Deathblade.png",
  "嗜血者": "DA_Bloodthirster.png",
  "死亡之帽": "DA_RabadonsDeathcap.png",
  "寶石手套": "DA_JeweledGauntlet.png",
  "精進之矛": "DA_SpearOfShojin.png",
  "大天使之杖": "DA_ArchangelsStaff.png",
  "藍Buff": "DA_BlueBuff.png",
  "海克斯科技槍刃": "DA_HextechGunblade.png",
  "正義手套": "DA_HandOfJustice.png",
  "泰坦的決意": "DA_TitansResolve.png",
  "石像鬼磐核": "DA_GargoyleStoneplate.png",
  "黑魔禁書": "DA_Morellonomicon.png",
  "海妖之怒": "DA_KrakensFury.png",
  "好戰者鎧甲": "DA_WarmogsArmor.png",
  "龍之爪": "DA_DragonsClaw.png",
  "刺藤胸甲": "DA_BrambleVest.png",
  "皇冠守衛": "DA_Crownguard.png",
  "適性神盔": "DA_AdaptiveHelm.png",
  "水銀兜帽": "DA_Quicksilver.png",
  "日炎斗篷": "DA_SunfireCape.png",
};

export const UNITS: Record<string, UnitDef> = {
  elise: { id: "elise", name: "伊莉絲", cost: 1, traits: ["ionic"], portrait: "DA_Elise19.png" },
  yunara: { id: "yunara", name: "尤娜拉", cost: 1, traits: ["ionic"], portrait: "DA_Yunara19.png" },
  annie: { id: "annie", name: "安妮", cost: 2, traits: ["ionic"], portrait: "DA_Annie19.png" },
  lux: { id: "lux", name: "拉克絲", cost: 2, traits: ["ionic"], portrait: "DA_Lux19.png" },
  aurora: { id: "aurora", name: "歐羅拉", cost: 4, traits: ["ionic"], portrait: "DA_Aurora19.png" },
  jinx: { id: "jinx", name: "吉茵珂絲", cost: 4, traits: ["ionic", "hitmaker"], portrait: "DA_Jinx19.png" },
  shyvana: { id: "shyvana", name: "希瓦娜", cost: 4, traits: ["ionic"], portrait: "DA_Shyvana19.png" },
  lillia: { id: "lillia", name: "莉莉亞", cost: 1, traits: ["kda"], portrait: "DA_Lillia19.png" },
  neeko: { id: "neeko", name: "妮可", cost: 1, traits: ["kda"], portrait: "DA_Neeko19.png" },
  gragas: { id: "gragas", name: "古拉格斯", cost: 2, traits: ["kda"], portrait: "DA_Gragas19.png" },
  evelynn: { id: "evelynn", name: "伊芙琳", cost: 3, traits: ["kda"], portrait: "DA_Evelynn19.png" },
  kaisa: { id: "kaisa", name: "凱莎", cost: 3, traits: ["kda"], portrait: "DA_Kaisa19.png" },
  ahri: { id: "ahri", name: "阿璃", cost: 4, traits: ["kda"], portrait: "DA_19_Ahri.png" },
  leona: { id: "leona", name: "雷歐娜", cost: 4, traits: ["kda"], portrait: "DA_Leona19.png" },
  taric: { id: "taric", name: "塔里克", cost: 1, traits: ["beach"], portrait: "DA_Taric19.png" },
  zoe: { id: "zoe", name: "柔依", cost: 1, traits: ["beach"], portrait: "DA_Zoe19.png" },
  ashe: { id: "ashe", name: "艾希", cost: 2, traits: ["beach"], portrait: "DA_Ashe19.png" },
  renekton: { id: "renekton", name: "雷尼克頓", cost: 2, traits: ["beach"], portrait: "DA_Renekton19.png" },
  syndra: { id: "syndra", name: "星朵拉", cost: 3, traits: ["beach"], portrait: "DA_Syndra19.png" },
  graves: { id: "graves", name: "葛雷夫", cost: 4, traits: ["beach"], portrait: "DA_Graves19.png" },
  zac: { id: "zac", name: "札克", cost: 4, traits: ["beach"], portrait: "DA_Zac19.png" },
  taliyah: { id: "taliyah", name: "塔莉雅", cost: 5, traits: ["beach"], portrait: "DA_Taliyah19.png" },
  katarina: { id: "katarina", name: "卡特蓮娜", cost: 1, traits: ["classical"], portrait: "DA_Katarina19.png" },
  nasus: { id: "nasus", name: "納瑟斯", cost: 2, traits: ["classical"], portrait: "DA_Nasus19.png" },
  renata: { id: "renata", name: "睿娜妲．格萊斯克", cost: 2, traits: ["classical"], portrait: "DA_RenataGlasc19.png" },
  samira: { id: "samira", name: "煞蜜拉", cost: 2, traits: ["classical"], portrait: "DA_Samira19.png" },
  jhin: { id: "jhin", name: "燼", cost: 4, traits: ["classical"], portrait: "DA_Jhin19.png" },
  thresh: { id: "thresh", name: "瑟雷西", cost: 4, traits: ["classical"], portrait: "DA_Thresh19.png" },
  vladimir: { id: "vladimir", name: "弗拉迪米爾", cost: 5, traits: ["classical"], portrait: "DA_Vladimir19.png" },
  jax: { id: "jax", name: "賈克斯", cost: 2, traits: ["edm"], portrait: "DA_Jax19.png" },
  vi: { id: "vi", name: "菲艾", cost: 5, traits: ["edm"], portrait: "DA_Vi19.png" },
  wukong: { id: "wukong", name: "悟空", cost: 4, traits: ["gufeng"], portrait: "DA_Wukong19.png" },
  xayah: { id: "xayah", name: "剎雅", cost: 4, traits: ["gufeng", "hitmaker"], portrait: "DA_Xayah19.png" },
  janna: { id: "janna", name: "珍娜", cost: 5, traits: ["gufeng"], portrait: "DA_Janna19.png" },
  leesin: { id: "leesin", name: "李星", cost: 5, traits: ["gufeng"], portrait: "DA_LeeSin19.png" },
  kayn: { id: "kayn", name: "慨影", cost: 1, traits: ["heart"], portrait: "DA_Kayn19.png" },
  sett: { id: "sett", name: "賽特", cost: 1, traits: ["heart"], portrait: "DA_Sett19.png" },
  ezreal: { id: "ezreal", name: "伊澤瑞爾", cost: 2, traits: ["heart"], portrait: "DA_Ezreal19.png" },
  ksante: { id: "ksante", name: "卡桑帝", cost: 3, traits: ["heart"], portrait: "DA_KSante19.png" },
  yone: { id: "yone", name: "犽凝", cost: 4, traits: ["heart"], portrait: "DA_Yone19.png" },
  aphelios: { id: "aphelios", name: "亞菲利歐", cost: 5, traits: ["heart"], portrait: "DA_Aphelios19.png" },
  kobuko: { id: "kobuko", name: "柯布柯", cost: 1, traits: ["hyper"], portrait: "DA_Kobuko19.png" },
  ziggs: { id: "ziggs", name: "希格斯", cost: 1, traits: ["hyper"], portrait: "DA_Ziggs19.png" },
  lulu: { id: "lulu", name: "露璐", cost: 2, traits: ["hyper"], portrait: "DA_Lulu19.png" },
  tristana: { id: "tristana", name: "崔絲塔娜", cost: 2, traits: ["hyper", "hitmaker"], portrait: "DA_Tristana19.png" },
  teemo: { id: "teemo", name: "提摩", cost: 5, traits: ["hyper"], portrait: "DA_Teemo19.png" },
  illaoi: { id: "illaoi", name: "伊羅旖", cost: 2, traits: ["illbeats"], portrait: "DA_Illaoi19.png" },
  braum: { id: "braum", name: "布郎姆", cost: 3, traits: ["illbeats"], portrait: "DA_Braum19.png" },
  draven: { id: "draven", name: "達瑞文", cost: 3, traits: ["illbeats"], portrait: "DA_Draven19.png" },
  yuumi: { id: "yuumi", name: "悠咪", cost: 4, traits: ["illbeats"], portrait: "DA_Yuumi19.png" },
  lucian: { id: "lucian", name: "路西恩", cost: 2, traits: ["jazz", "hitmaker"], portrait: "DA_Lucian19.png" },
  galio: { id: "galio", name: "加里歐", cost: 3, traits: ["jazz", "frontman"], portrait: "DA_Galio19.png" },
  gnar: { id: "gnar", name: "吶兒", cost: 1, traits: ["pentakill"], portrait: "DA_Gnar19.png" },
  olaf: { id: "olaf", name: "歐拉夫", cost: 1, traits: ["pentakill", "rock"], portrait: "DA_Olaf19.png" },
  karthus: { id: "karthus", name: "卡爾瑟斯", cost: 2, traits: ["pentakill"], portrait: "DA_Karthus19.png" },
  viego: { id: "viego", name: "維爾戈", cost: 3, traits: ["pentakill"], portrait: "DA_Viego19.png" },
  kayle: { id: "kayle", name: "凱爾", cost: 4, traits: ["pentakill"], portrait: "DA_Kayle19.png" },
  yorick: { id: "yorick", name: "約瑞科", cost: 4, traits: ["pentakill"], portrait: "DA_Yorick19.png" },
  mordekaiser: { id: "mordekaiser", name: "魔鬥凱薩", cost: 5, traits: ["pentakill"], portrait: "DA_Mordekaiser19.png" },
  mel: { id: "mel", name: "梅爾", cost: 4, traits: ["rb"], portrait: "DA_Mel19.png" },
  rell: { id: "rell", name: "銳兒", cost: 5, traits: ["rb"], portrait: "DA_Rell19.png" },
  varus: { id: "varus", name: "法洛士", cost: 1, traits: ["rock"], portrait: "DA_Varus19.png" },
  camille: { id: "camille", name: "卡蜜兒", cost: 2, traits: ["rock"], portrait: "DA_Camille19.png" },
  swain: { id: "swain", name: "斯溫", cost: 3, traits: ["rock"], portrait: "DA_Swain19.png" },
  locke: { id: "locke", name: "洛克", cost: 4, traits: ["rock"], portrait: "DA_Locke19.png" },
  vayne: { id: "vayne", name: "汎", cost: 4, traits: ["rock"], portrait: "DA_Vayne19.png" },
  pyke: { id: "pyke", name: "派克", cost: 5, traits: ["rock"], portrait: "DA_Pyke19.png" },
  kennen: { id: "kennen", name: "凱能", cost: 1, traits: ["truedmg"], portrait: "DA_Kennen19.png" },
  qiyana: { id: "qiyana", name: "姬亞娜", cost: 2, traits: ["truedmg"], portrait: "DA_Qiyana19.png" },
  ekko: { id: "ekko", name: "艾克", cost: 3, traits: ["truedmg"], portrait: "DA_Ekko19.png" },
  senna: { id: "senna", name: "姍娜", cost: 3, traits: ["truedmg", "hitmaker"], portrait: "DA_Senna19.png" },
  yasuo: { id: "yasuo", name: "犽宿", cost: 4, traits: ["truedmg"], portrait: "DA_Yasuo19.png" },
  seraphine: { id: "seraphine", name: "瑟菈紛", cost: 2, traits: ["indie"], portrait: "DA_Seraphine19_Indie.png" },
  alistar: { id: "alistar", name: "亞歷斯塔", cost: 4, traits: ["country"], portrait: "DA_Alistar19.png" },
  nidalee: { id: "nidalee", name: "奈德麗", cost: 5, traits: ["mariachi"], portrait: "DA_Nidalee19.png" },
};

export function unitById(id: string): UnitDef {
  const unit = UNITS[id];
  if (!unit) throw new Error(`未知單位 ${id}`);
  return unit;
}

export interface PlacedUnit {
  id: string;
  stars: number;
  items?: string[];
}

export interface ActiveTrait {
  id: string;
  name: string;
  count: number;
  countMode: "units" | "stars";
  breakpoints: number[];
  unique: boolean;
  kind: TraitKind;
  tier: number;
}

export function activeTraits(board: PlacedUnit[]): ActiveTrait[] {
  const buckets = new Map<string, { units: number; stars: number }>();
  for (const placed of board) {
    const unit = unitById(placed.id);
    for (const traitId of unit.traits) {
      const bucket = buckets.get(traitId) ?? { units: 0, stars: 0 };
      bucket.units += 1;
      bucket.stars += placed.stars;
      buckets.set(traitId, bucket);
    }
  }
  const active: ActiveTrait[] = [];
  for (const [id, bucket] of buckets) {
    const trait = TRAITS[id];
    if (!trait) continue;
    const count = trait.countMode === "stars" ? bucket.stars : bucket.units;
    if (count < trait.breakpoints[0]!) continue;
    const tier = trait.breakpoints.filter((breakpoint) => count >= breakpoint).length;
    active.push({
      id,
      name: trait.name,
      count,
      countMode: trait.countMode,
      breakpoints: trait.breakpoints,
      unique: trait.unique,
      kind: trait.kind,
      tier,
    });
  }
  return active.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-Hant"));
}

export function toClusterTraits(traits: ActiveTrait[]): ClusterTrait[] {
  return traits.map((trait) => ({
    id: trait.id,
    kind: trait.kind,
    unique: trait.unique,
    tier: trait.tier,
    unitCount: trait.count,
  }));
}
