import type { DatasetMeta, ServerId } from "./types";

export const SERVER_LABEL: Record<ServerId, string> = {
  TW2: "台服",
  KR: "韓服",
  NA1: "美服",
};

export const SERVER_CODE: Record<ServerId, string> = {
  TW2: "TW2",
  KR: "KR",
  NA1: "NA1",
};

export function rankFloorLabel(rankFilter: DatasetMeta["rankFilter"]): string {
  switch (rankFilter) {
    case "EMERALD+":
      return "翡翠以上";
    case "DIAMOND+":
      return "鑽石以上";
  }
}

export function formatPercent(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

export function formatScore(score: number): string {
  return score.toFixed(1);
}

export function formatPlace(place: number): string {
  return place.toFixed(2);
}

export function formatInt(value: number): string {
  return new Intl.NumberFormat("zh-Hant-HK").format(value);
}

export function formatPoints(gap: number): string {
  return `${(gap * 100).toFixed(1)} 個百分點`;
}

export function formatUpdated(iso: string): string {
  const text = new Intl.DateTimeFormat("zh-Hant-HK", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
  return `${text}（香港時間）`;
}

export function formatCutoff(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}（香港時間）`;
}
