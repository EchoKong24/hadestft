import { ResilientImg } from "./ResilientImg";

export interface TraitColumnItem {
  id: string;
  name: string;
  icon?: string | null;
  count: number;
  countMode?: "units" | "stars";
  breakpoints: readonly number[];
  unique?: boolean;
  active?: boolean;
}

type TraitTier = "unique" | "prismatic" | "gold" | "silver" | "bronze" | "inactive";

function resolveTraitTier(trait: TraitColumnItem): TraitTier {
  const bps = trait.breakpoints;
  const active = trait.active ?? (bps.length === 0 ? trait.count > 0 : trait.count >= bps[0]!);
  if (!active) return "inactive";
  if (trait.unique) return "unique";
  if (bps.length === 0) return "bronze";
  let reached = -1;
  for (let i = 0; i < bps.length; i++) {
    if (trait.count >= bps[i]!) reached = i;
  }
  if (reached < 0) return "inactive";
  if (bps.length === 1) return "gold";
  if (bps.length === 2) return reached === 0 ? "bronze" : "gold";
  if (reached === 0) return "bronze";
  if (reached === 1) return "silver";
  if (reached === 2) return "gold";
  return "prismatic";
}

const TIER_RANK: Record<TraitTier, number> = {
  prismatic: 5,
  unique: 4,
  gold: 3,
  silver: 2,
  bronze: 1,
  inactive: 0,
};

export function TraitColumn({
  traits,
  emptyText = "沒有可顯示的羈絆。",
}: {
  traits: readonly TraitColumnItem[];
  emptyText?: string;
}) {
  if (traits.length === 0) {
    return (
      <aside className="ig-traits is-empty" aria-label="羈絆">
        <p className="ig-traits-empty">{emptyText}</p>
      </aside>
    );
  }

  const ordered = [...traits]
    .map((trait) => ({ trait, tier: resolveTraitTier(trait) }))
    .sort(
      (a, b) =>
        TIER_RANK[b.tier] - TIER_RANK[a.tier] ||
        b.trait.count - a.trait.count ||
        a.trait.name.localeCompare(b.trait.name, "zh-Hant"),
    );

  return (
    <aside className="ig-traits" aria-label="已啟動羈絆">
      <ul className="ig-trait-list">
        {ordered.map(({ trait, tier }) => {
          const bpText =
            trait.breakpoints.length > 0 ? `（斷點 ${trait.breakpoints.join(" / ")}）` : "";
          const modeText = trait.countMode === "stars" ? " · 星級合計" : "";
          return (
            <li
              key={trait.id}
              className={`ig-trait is-${tier}`}
              title={`${trait.name} ${trait.count}${bpText}${modeText}`}
            >
              <span className="ig-trait-hex" aria-hidden="true">
                {trait.icon ? (
                  <ResilientImg src={`${import.meta.env.BASE_URL}icons/set19/${trait.icon}`} alt="" />
                ) : (
                  <span>{trait.name.slice(0, 1)}</span>
                )}
              </span>
              <span className="ig-trait-name">{trait.name}</span>
              <span className="ig-trait-count">{trait.count}</span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
