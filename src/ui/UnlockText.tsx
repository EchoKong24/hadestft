import type { ReactNode } from "react";
import type { ReferenceChampion } from "../domain/reference";
import { ResilientImg } from "./ResilientImg";

const SPECIAL_TOKENS: ReadonlyArray<{ token: string; champId: string; label: string }> = [
  { token: "True Damage 阿卡莉", champId: "DA_Akali_TrueDamage19", label: "True Damage 阿卡莉" },
  { token: "K/DA 阿卡莉", champId: "DA_AkaliKDA19", label: "K/DA 阿卡莉" },
];

/**
 * Render an unlock condition string with inline champion portrait icons
 * wherever prerequisite champion names appear.
 */
export function UnlockText({
  text,
  champions,
}: {
  text: string;
  champions?: readonly ReferenceChampion[] | null;
}) {
  if (!champions || champions.length === 0) {
    return <span>{text}</span>;
  }

  const byId = new Map(champions.map((c) => [c.id, c]));
  const tokenMap = new Map<string, { icon: string; name: string }>();

  for (const sp of SPECIAL_TOKENS) {
    const champ = byId.get(sp.champId);
    if (champ) tokenMap.set(sp.token, { icon: champ.icon, name: sp.label });
  }
  for (const champ of champions) {
    if (champ.name === "阿卡莉") continue; // Handled explicitly via SPECIAL_TOKENS above
    if (champ.name.length < 2) continue; // Avoid single-character false positives (e.g. "汎", "關", "燼")
    if (!tokenMap.has(champ.name)) {
      tokenMap.set(champ.name, { icon: champ.icon, name: champ.name });
    }
  }

  const keys = [...tokenMap.keys()].sort((a, b) => b.length - a.length);
  if (keys.length === 0) return <span>{text}</span>;

  const escaped = keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "g");
  const parts = text.split(regex);

  const nodes: ReactNode[] = parts.map((part, idx) => {
    const hit = tokenMap.get(part);
    if (!hit) return part;
    return (
      <span key={`${part}-${idx}`} className="inline-champ-chip" title={hit.name}>
        <ResilientImg
          src={`${import.meta.env.BASE_URL}icons/set19/${hit.icon}`}
          alt={hit.name}
          draggable={false}
        />
        <span>{hit.name}</span>
      </span>
    );
  });

  return <span className="unlock-condition-text">{nodes}</span>;
}
