import type { CompRecord } from "./types";

export function compClipboard(comp: CompRecord): string {
  const lines = [comp.name, "", "擺位（推薦）"];
  for (const unit of comp.board) {
    const items = unit.items.length > 0 ? ` ${unit.items.join("、")}` : "";
    lines.push(`${unit.name} ${unit.stars}星${items}`);
  }
  lines.push("", "推薦出裝");
  if (comp.itemSets.length === 0) lines.push("（沒有）");
  for (const set of comp.itemSets) {
    const name = comp.board.find((unit) => unit.id === set.unitId)?.name ?? set.unitId;
    lines.push(`${set.role} ${name}：${set.items.map((item) => item.name).join("、")}`);
  }
  lines.push("", "符文", comp.augments.pattern || "（沒有類型）");
  for (const augment of comp.augments.entries) lines.push(augment.name);
  return lines.join("\n");
}
