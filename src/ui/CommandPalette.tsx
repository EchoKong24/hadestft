import { useEffect, useMemo, useRef, useState } from "react";
import type { ArtifactGuidesDoc } from "../domain/artifacts";
import { loadArtifactGuides, loadReference, peekArtifactGuides, peekReference } from "../domain/dataCache";
import { formatPlace, formatScore } from "../domain/format";
import { itemLabelMap } from "../domain/liveBoard";
import type { ReferenceData } from "../domain/reference";
import { compMatches } from "../domain/search";
import type { FilterId } from "../domain/score";
import type { ViewComp } from "../domain/view";
import { formatHash } from "../state";
import { Portrait } from "./Portrait";
import { ResilientImg } from "./ResilientImg";

interface PaletteEntry {
  key: string;
  group: "陣容攻略" | "神器適配" | "英雄" | "裝備" | "羈絆" | "強化符文";
  title: string;
  subtitle: string;
  href: string;
  badge?: string;
  portraitIcon?: string | null;
  itemIcon?: string | null;
  traitIcon?: string | null;
  cost?: number;
}

export function CommandPalette({
  open,
  onClose,
  ranked,
  filter,
}: {
  open: boolean;
  onClose: () => void;
  ranked: ViewComp[] | null;
  filter: FilterId;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [refData, setRefData] = useState<ReferenceData | null>(() => peekReference());
  const [artifactGuides, setArtifactGuides] = useState<ArtifactGuidesDoc | null>(() => peekArtifactGuides());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    if (!peekReference()) {
      void loadReference()
        .then((data) => setRefData(data))
        .catch(() => {});
    } else {
      setRefData(peekReference());
    }
    if (!peekArtifactGuides()) {
      void loadArtifactGuides()
        .then((doc) => setArtifactGuides(doc))
        .catch(() => {});
    } else {
      setArtifactGuides(peekArtifactGuides());
    }
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const itemMap = useMemo(() => itemLabelMap(refData?.items ?? []), [refData]);
  const itemById = useMemo(() => new Map((refData?.items ?? []).map((item) => [item.id, item])), [refData]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim();
    const needle = q.toLocaleLowerCase("zh-Hant");
    const out: PaletteEntry[] = [];

    if (ranked) {
      const matchedComps = q
        ? ranked.filter((v) => compMatches(v.comp, q, itemMap)).slice(0, 6)
        : ranked.slice(0, 6);
      for (const v of matchedComps) {
        out.push({
          key: `comp:${v.comp.id}`,
          group: "陣容攻略",
          title: v.comp.name,
          subtitle: `綜合分 ${formatScore(v.score)} · 平均 ${formatPlace(v.avgPlacement)}`,
          badge: `${v.tier} 級`,
          href: formatHash({ name: "comp", id: v.comp.id, filter }),
          portraitIcon: v.comp.carry.icon,
        });
      }
    }

    if (artifactGuides && needle) {
      let artCount = 0;
      for (const guide of artifactGuides.artifacts) {
        const refItem = itemById.get(guide.id);
        const name = refItem?.name ?? guide.id;
        const hit =
          name.toLocaleLowerCase("zh-Hant").includes(needle) ||
          guide.id.toLocaleLowerCase("zh-Hant").includes(needle) ||
          guide.aliases.some((alias) => alias.toLocaleLowerCase("zh-Hant").includes(needle)) ||
          guide.shortDesc.toLocaleLowerCase("zh-Hant").includes(needle);
        if (hit) {
          out.push({
            key: `artifact:${guide.id}`,
            group: "神器適配",
            title: name,
            subtitle: guide.shortDesc,
            badge: `${guide.tier} 級神器`,
            href: formatHash({ name: "artifacts", mode: "artifact", artifactId: guide.id }),
            itemIcon: refItem?.icon ?? null,
          });
          artCount += 1;
          if (artCount >= 5) break;
        }
      }
    }

    if (refData && needle) {
      for (const champ of refData.champions) {
        if (
          champ.name.toLocaleLowerCase("zh-Hant").includes(needle) ||
          champ.traits.some((t) => t.toLocaleLowerCase("zh-Hant").includes(needle))
        ) {
          out.push({
            key: `champ:${champ.id}`,
            group: "英雄",
            title: champ.name,
            subtitle: champ.traits.join(" · "),
            badge: `${champ.cost} 費`,
            href: formatHash({ name: "champion", id: champ.id }),
            portraitIcon: champ.icon,
            cost: champ.cost,
          });
          if (out.filter((e) => e.group === "英雄").length >= 6) break;
        }
      }

      for (const item of refData.items) {
        if (item.name.toLocaleLowerCase("zh-Hant").includes(needle)) {
          out.push({
            key: `item:${item.id}`,
            group: "裝備",
            title: item.name,
            subtitle: item.stats?.join(" · ") || item.category || "裝備",
            href: formatHash({ name: "data", section: "items", q: item.name }),
            itemIcon: item.icon,
          });
          if (out.filter((e) => e.group === "裝備").length >= 5) break;
        }
      }

      for (const trait of refData.traits) {
        if (trait.name.toLocaleLowerCase("zh-Hant").includes(needle)) {
          out.push({
            key: `trait:${trait.id}`,
            group: "羈絆",
            title: trait.name,
            subtitle: trait.effect?.slice(0, 48) ?? "查看羈絆效果與英雄",
            href: formatHash({ name: "data", section: "traits", q: trait.name }),
            traitIcon: trait.icon,
          });
          if (out.filter((e) => e.group === "羈絆").length >= 4) break;
        }
      }

      for (const aug of refData.augments) {
        if (aug.name.toLocaleLowerCase("zh-Hant").includes(needle)) {
          out.push({
            key: `aug:${aug.id}`,
            group: "強化符文",
            title: aug.name,
            subtitle: aug.description.slice(0, 52),
            badge: aug.tier ?? undefined,
            href: formatHash({ name: "data", section: "augments", q: aug.name }),
            itemIcon: aug.icon,
          });
          if (out.filter((e) => e.group === "強化符文").length >= 4) break;
        }
      }
    }

    return out;
  }, [query, ranked, refData, artifactGuides, itemById, itemMap, filter]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((cur) => (entries.length === 0 ? 0 : (cur + 1) % entries.length));
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((cur) => (entries.length === 0 ? 0 : (cur - 1 + entries.length) % entries.length));
        return;
      }
      if (event.key === "Enter" && entries[activeIndex]) {
        event.preventDefault();
        window.location.hash = entries[activeIndex]!.href;
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, entries, activeIndex, onClose]);

  if (!open) return null;

  const groups: { name: PaletteEntry["group"]; items: { entry: PaletteEntry; idx: number }[] }[] = [];
  entries.forEach((entry, idx) => {
    const existing = groups.find((g) => g.name === entry.group);
    if (existing) existing.items.push({ entry, idx });
    else groups.push({ name: entry.group, items: [{ entry, idx }] });
  });

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="全站快速搜尋"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmd-palette">
        <div className="cmd-input-row">
          <svg className="cmd-search-icon" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path
              fill="currentColor"
              fillRule="evenodd"
              d="M9 3.5a5.5 5.5 0 1 0 3.473 9.766l3.63 3.63a.75.75 0 1 0 1.06-1.06l-3.63-3.63A5.5 5.5 0 0 0 9 3.5ZM5 9a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z"
              clipRule="evenodd"
            />
          </svg>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="快速搜尋陣容、神器（如金身／賭徒）、英雄、裝備或符文…"
            aria-label="全站快速搜尋輸入框"
          />
          <button type="button" className="cmd-esc" onClick={onClose} aria-label="關閉搜尋">
            ESC
          </button>
        </div>

        <div className="cmd-results" role="listbox" aria-label="搜尋結果">
          {groups.length === 0 ? (
            <p className="cmd-empty">找不到符合「{query}」的陣容、英雄或圖鑑項目。</p>
          ) : (
            groups.map((group) => (
              <div key={group.name} className="cmd-group">
                <p className="cmd-group-label">{group.name}</p>
                <ul>
                  {group.items.map(({ entry, idx }) => {
                    const active = idx === activeIndex;
                    return (
                      <li key={entry.key}>
                        <a
                          href={entry.href}
                          role="option"
                          aria-selected={active}
                          className={active ? "cmd-item is-active" : "cmd-item"}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={onClose}
                        >
                          <span className="cmd-item-thumb" data-cost={entry.cost}>
                            {entry.portraitIcon !== undefined ? (
                              <Portrait icon={entry.portraitIcon} name={entry.title} />
                            ) : entry.traitIcon ? (
                              <ResilientImg
                                className="ref-icon hex"
                                src={`${import.meta.env.BASE_URL}icons/set19/${entry.traitIcon}`}
                                alt=""
                              />
                            ) : entry.itemIcon ? (
                              <ResilientImg
                                src={`${import.meta.env.BASE_URL}icons/set19/${entry.itemIcon}`}
                                alt=""
                              />
                            ) : (
                              <span>{entry.title.slice(0, 1)}</span>
                            )}
                          </span>
                          <span className="cmd-item-copy">
                            <strong>{entry.title}</strong>
                            <small>{entry.subtitle}</small>
                          </span>
                          {entry.badge && <span className="cmd-item-badge">{entry.badge}</span>}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>

        <div className="cmd-foot">
          <span>↑↓ 移動</span>
          <span>Enter 開啟</span>
          <span>ESC 關閉</span>
        </div>
      </div>
    </div>
  );
}
