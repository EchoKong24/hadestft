export interface UnlockCondition {
  id: string;
  name: string;
  level: number | null;
  condition: string;
  traitHint?: string;
}

export const SET19_UNLOCKS: readonly UnlockCondition[] = [
  { id: "DA_Kobuko19", name: "柯布柯", level: null, condition: "裝備 1 件道具的 2 星希格斯。" },
  { id: "DA_Ashe19", name: "艾希", level: null, condition: "裝備 2 件道具的海灘流行樂英雄。" },
  { id: "DA_Lulu19", name: "露璐", level: null, condition: "讓超流行英雄在特性啟動時施放 10 次技能。" },
  { id: "DA_Samira19", name: "煞蜜拉", level: null, condition: "為古典樂、叛徒或炫技射手英雄裝備 2 件道具。" },
  { id: "DA_Seraphine19_Indie", name: "瑟菈紛", level: null, condition: "在階段 2 聯合徵召前重抽 4 次。" },
  { id: "DA_Tristana19", name: "崔絲塔娜", level: null, condition: "啟動超流行特性並取得 5 次擊殺。" },
  { id: "DA_Evelynn19", name: "伊芙琳", level: null, condition: "部署 3 名不同的 K/DA 或叛徒英雄。" },
  { id: "DA_Tibbers19", name: "泰貝爾", level: null, condition: "持有 1 件道具的 2 星安妮。" },
  { id: "DA_Alistar19", name: "亞歷斯塔", level: 7, condition: "裝備鎖子甲給法師或射手。" },
  { id: "DA_Alune19", name: "亞盧妮", level: 7, condition: "部署 4 名不同的心鋼之聲或不世之才英雄。" },
  { id: "DA_Jinx19", name: "吉茵珂絲", level: 7, condition: "Ionic Spark 或金曲製造機英雄裝備 3 件道具。" },
  { id: "DA_Kayle19", name: "凱爾", level: 7, condition: "部署 4 名不同的殺五社或迅捷先鋒英雄。" },
  { id: "DA_Thresh19", name: "瑟雷西", level: null, condition: "敵軍被古典樂迷倒累計 275 秒。" },
  { id: "DA_Vayne19", name: "汎", level: 7, condition: "擁有 5 個不重複星等的搖滾樂或炫技射手。" },
  { id: "DA_Wukong19", name: "悟空", level: null, condition: "在場上派出剎雅時，友軍累計造成 25,000 傷害。" },
  { id: "DA_Yasuo19", name: "犽宿", level: 7, condition: "擁有 6 個不重複星等的 True Damage 或殺戮者英雄。" },
  { id: "DA_Zac19", name: "札克", level: 7, condition: "部署 5 名不同的海灘流行樂或重裝戰士英雄。" },
  { id: "DA_AkaliKDA19", name: "阿卡莉", level: null, traitHint: "K/DA", condition: "擁有 12 個不重複星等的 K/DA，且尚未解鎖 True Damage 阿卡莉。" },
  { id: "DA_Akali_TrueDamage19", name: "阿卡莉", level: null, traitHint: "True Damage", condition: "尚未解鎖 K/DA 阿卡莉時，獲得 320 True Damage 閃光。" },
  { id: "DA_Aphelios19", name: "亞菲利歐", level: null, condition: "擁有 2 星亞盧妮或犽凝。" },
  { id: "DA_Gwen19", name: "關", level: null, condition: "Ionic Spark 粉絲應援累計 250 次。" },
  { id: "DA_Janna19", name: "珍娜", level: null, condition: "部署剎雅時累計獲得 25 利息。" },
  { id: "DA_LeeSin19", name: "李星", level: null, condition: "在場上派出剎雅時，對玩家累計造成 40 傷害。" },
  { id: "DA_Mordekaiser19", name: "魔鬥凱薩", level: null, condition: "擁有 9 個不重複星等的殺五社單位。" },
  { id: "DA_Pyke19", name: "派克", level: 7, condition: "戰鬥結束時擁有 85 或更多金錢。" },
  { id: "DA_Taliyah19", name: "塔莉雅", level: null, condition: "各費用皆有英雄在海灘流行樂棋格上開始戰鬥。" },
  { id: "DA_Teemo19", name: "提摩", level: null, condition: "收集 900 超流行熱度。" },
  { id: "DA_Vladimir19", name: "弗拉迪米爾", level: 8, condition: "戰場前 2 排只部署 1 位英雄。" },
  { id: "DA_BaronNashor19", name: "巴龍納什", level: null, condition: "收集全部 5 種神祕樂器，並用我方最強大的馬爾札哈造成 60,000 傷害。" },
  { id: "DA_Rakan19", name: "銳空", level: null, condition: "在等級 8 以上時連贏 4 場戰鬥，或連輸 3 場戰鬥。" },
  { id: "DA_Smeech19", name: "斯米奇", level: 9, condition: "同時啟動 9 項以上非唯一特性。" },
  { id: "DA_Sona19", name: "索娜", level: 10, condition: "合作英雄在玩家戰鬥期間累計受到 20 次鼓舞。" },
];

const BY_ID = new Map(SET19_UNLOCKS.map((item) => [item.id, item]));

export function unlockConditionFor(
  unit: { id: string; name: string },
  compTraits: readonly string[] = [],
): UnlockCondition | undefined {
  const exact = BY_ID.get(unit.id);
  if (exact) return exact;
  const matches = SET19_UNLOCKS.filter((item) => item.name === unit.name);
  if (matches.length <= 1) return matches[0];
  return matches.find((item) => item.traitHint && compTraits.includes(item.traitHint)) ?? matches[0];
}
