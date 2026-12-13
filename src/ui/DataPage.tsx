import { useEffect, useMemo, useRef, useState } from "react";
import { DATA_SECTIONS, type DataSection, type ReferenceData } from "../domain/reference";
import type { ViewComp } from "../domain/view";
import { formatHash } from "../state";
import { SET19_LEVEL_XP, SET19_POOL_SIZES, SET19_SHOP_ODDS, rollHitProbability } from "../domain/odds";
import { CollabQuery } from "./CollabQuery";
import { Portrait } from "./Portrait";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; data: ReferenceData }
  | { status: "error"; message: string };

export function DataPage({
  section,
  onSection,
  query,
  onQuery,
  collab,
  onCollab,
  ranked,
}: {
  section: DataSection;
  onSection: (section: DataSection) => void;
  query: string;
  onQuery: (query: string) => void;
  collab: string[];
  onCollab: (names: string[]) => void;
  ranked: ViewComp[] | null;
}) {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}data/reference.json`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as ReferenceData;
      })
      .then((data) => {
        if (!data?.champions || !data.items || !data.traits || !data.augments) {
          throw new Error("資料格式不完整");
        }
        setState({ status: "ready", data });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ status: "error", message: "讀不到遊戲資料。參考檔在 public/data/reference.json。" });
      });
    return () => controller.abort();
  }, []);

  const needle = query.trim().toLocaleLowerCase("zh-Hant");
  const matches = (name: string) => !needle || name.toLocaleLowerCase("zh-Hant").includes(needle);
  const searchable = section === "champions" || section === "items" || section === "traits" || section === "augments";

  const heading = DATA_SECTIONS.find((item) => item.id === section)?.label ?? "數據";

  return (
    <main className="data-page">
      <header className="data-head">
        <p className="data-back">
          <a href={formatHash({ name: "home", filter: "all" })}>返回分層</a>
        </p>
        <h1>數據</h1>
        <p>
          名稱、費用和圖示來自 Data Dragon {state.status === "ready" ? state.data.source.patch : "16.23.1"}。這裡不排強度。
        </p>
      </header>

      <div className="data-tabs" role="tablist" aria-label="數據分類">
        {DATA_SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`tab-${item.id}`}
            aria-selected={section === item.id}
            aria-controls={`panel-${item.id}`}
            className={section === item.id ? "is-on" : ""}
            onClick={() => onSection(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {state.status === "loading" && <p className="empty">正在讀取遊戲資料。</p>}
      {state.status === "error" && <p className="empty">{state.message}</p>}
      {state.status === "ready" && (
        <section
          role="tabpanel"
          id={`panel-${section}`}
          aria-labelledby={`tab-${section}`}
          className="data-panel"
        >
          <div className="data-panel-head">
            <h2>{heading}</h2>
            {searchable && (
              <input
                className="ref-search"
                type="search"
                value={query}
                placeholder="搜尋名稱"
                aria-label={`搜尋${heading}`}
                onChange={(event) => onQuery(event.target.value)}
              />
            )}
          </div>
          {section === "champions" && <Champions data={state.data} matches={matches} hasQuery={Boolean(needle)} />}
          {section === "collab" && (
            <CollabQuery data={state.data} selected={collab} onChange={onCollab} ranked={ranked} />
          )}
          {section === "items" && <Items data={state.data} matches={matches} hasQuery={Boolean(needle)} />}
          {section === "traits" && <Traits data={state.data} matches={matches} />}
          {section === "augments" && <Augments data={state.data} matches={matches} hasQuery={Boolean(needle)} />}
          {section === "augment-rewards" && <RewardSections table={state.data.augmentRewards} />}
          {section === "trait-rewards" && state.data.traitRewards && <RewardSections table={state.data.traitRewards} />}
          {section === "true-damage" && <TrueDamage table={state.data.trueDamageRewards} />}
          {section === "odds" && <OddsSection />}
        </section>
      )}
    </main>
  );
}

function Champions({
  data,
  matches,
  hasQuery,
}: {
  data: ReferenceData;
  matches: (name: string) => boolean;
  hasQuery: boolean;
}) {
  const [onlyUnlockable, setOnlyUnlockable] = useState(false);
  const [selectedCost, setSelectedCost] = useState<number | null>(null);
  const unlockCount = useMemo(() => data.champions.filter((row) => Boolean(row.unlock)).length, [data.champions]);
  const rows = useMemo(
    () =>
      data.champions.filter(
        (row) => matches(row.name) && (!onlyUnlockable || Boolean(row.unlock)),
      ),
    [data.champions, matches, onlyUnlockable],
  );
  const groups = useMemo(() => {
    const byCost = new Map<number, typeof rows>();
    for (const row of rows) {
      const list = byCost.get(row.cost);
      if (list) list.push(row);
      else byCost.set(row.cost, [row]);
    }
    return [...byCost.entries()].sort((a, b) => a[0] - b[0]);
  }, [rows]);

  const activeCost = useMemo(() => {
    if (selectedCost === null) return null;
    return groups.some(([cost]) => cost === selectedCost) ? selectedCost : null;
  }, [groups, selectedCost]);

  const visibleGroups = useMemo(() => {
    if (activeCost !== null) return groups.filter(([cost]) => cost === activeCost);
    if (hasQuery) return groups;
    return [];
  }, [groups, activeCost, hasQuery]);

  return (
    <>
      <p className="ref-note">{data.source.champions}</p>
      <div className="champ-filter-row">
        <div className="filters" role="group" aria-label="角色類型篩選">
          <button type="button" className={!onlyUnlockable ? "is-on" : ""} onClick={() => setOnlyUnlockable(false)}>
            全部 <small>{data.champions.length}</small>
          </button>
          <button type="button" className={onlyUnlockable ? "is-on" : ""} onClick={() => setOnlyUnlockable(true)}>
            可解鎖英雄 <small>{unlockCount}</small>
          </button>
        </div>
        <p className="ref-count">{rows.length} 名</p>
      </div>

      {rows.length === 0 ? (
        <p className="empty">沒有符合的名稱。</p>
      ) : (
        <>
          <div className="cost-btn-row" role="group" aria-label="依費用顯示英雄">
            {groups.map(([cost, units]) => {
              const on = activeCost === cost;
              return (
                <button
                  key={cost}
                  type="button"
                  className={on ? "cost-btn is-on" : "cost-btn"}
                  data-cost={cost}
                  aria-pressed={on}
                  onClick={() => setSelectedCost((prev) => (prev === cost ? null : cost))}
                >
                  <strong>{cost} 費</strong>
                  <small>{units.length} 名</small>
                </button>
              );
            })}
          </div>

          {visibleGroups.length === 0 ? (
            <p className="cost-btn-hint">點選上方費用按鈕即可顯示該費用英雄，點擊頭像可進入角色詳情頁。</p>
          ) : (
            visibleGroups.map(([cost, units]) => (
              <section key={cost} className="cost-group" aria-labelledby={`cost-${cost}`}>
                {hasQuery && activeCost === null && (
                  <h3 id={`cost-${cost}`} className="cost-heading" data-cost={cost}>
                    {cost} 費
                    <span>{units.length}</span>
                  </h3>
                )}
                <ul className="ref-champ-grid">
                  {units.map((row) => (
                    <li key={row.id}>
                      <a
                        className="ref-champ-tile"
                        href={formatHash({ name: "champion", id: row.id })}
                        title={`查看 ${row.name} 角色資料`}
                      >
                        <span className="ref-champ-tile-avatar" data-cost={row.cost}>
                          <Portrait icon={row.icon} name={row.name} />
                        </span>
                        <strong>{row.name}</strong>
                        <span className="ref-champ-tile-traits">
                          {row.traits.length > 0 ? row.traits.join(" · ") : "—"}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </>
  );
}

const ITEM_CAT_GROUPS: { id: string; label: string; rawCategories: string[] }[] = [
  { id: "component", label: "散件", rawCategories: ["散件"] },
  { id: "standard", label: "普通成裝", rawCategories: ["普通裝備"] },
  { id: "emblem", label: "轉職紋章", rawCategories: ["轉職紋章"] },
  { id: "artifact", label: "奧恩神器", rawCategories: ["奧恩神器與特殊裝備"] },
  { id: "radiant", label: "光明裝備", rawCategories: ["光明裝備"] },
  { id: "other", label: "消耗與其他", rawCategories: ["其他裝備 / 消耗品 / 專屬", "消耗品與任務道具"] },
];

function itemCatGroupId(rawCategory: string | undefined): string {
  const cat = rawCategory || "";
  for (const group of ITEM_CAT_GROUPS) {
    if (group.rawCategories.includes(cat)) return group.id;
  }
  return "other";
}

function itemPassiveLines(row: ReferenceData["items"][number]): string[] {
  if (!row.effect) return [];
  const lines = row.effect
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (row.stats && row.stats.length > 0 && lines.length > 0) {
    const statLine = row.stats.join("；");
    if (lines[0] === statLine) return lines.slice(1);
  }
  return lines;
}

function Items({
  data,
  matches,
  hasQuery,
}: {
  data: ReferenceData;
  matches: (name: string) => boolean;
  hasQuery: boolean;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const spotlightRef = useRef<HTMLElement>(null);

  const components = useMemo(
    () => data.items.filter((row) => row.category === "散件"),
    [data.items],
  );
  const compByName = useMemo(
    () => new Map(components.map((row) => [row.name, row])),
    [components],
  );
  const craftableMatches = useMemo(() => {
    if (picked.length === 0) return [];
    const pool = data.items.filter((row) => row.recipe.length === 2);
    if (picked.length === 1) {
      return pool.filter((row) => row.recipe.includes(picked[0]!));
    }
    const pickedSet = new Set(picked);
    const exact = pool.filter((row) => pickedSet.has(row.recipe[0]!) && pickedSet.has(row.recipe[1]!));
    return exact.length > 0 ? exact : pool.filter((row) => row.recipe.some((part) => pickedSet.has(part)));
  }, [data.items, picked]);
  const toggleComponent = (name: string) => {
    setPicked((cur) => (cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name]));
  };

  const rows = useMemo(() => data.items.filter((row) => matches(row.name)), [data.items, matches]);
  const groups = useMemo(() => {
    const byId = new Map<string, ReferenceData["items"]>();
    for (const g of ITEM_CAT_GROUPS) byId.set(g.id, []);
    for (const row of rows) {
      const gid = itemCatGroupId(row.category);
      byId.get(gid)!.push(row);
    }
    return ITEM_CAT_GROUPS.map((g) => ({ ...g, rows: byId.get(g.id) ?? [] })).filter((g) => g.rows.length > 0);
  }, [rows]);

  const activeCat = useMemo(() => {
    if (selectedCat === null) return null;
    return groups.some((g) => g.id === selectedCat) ? selectedCat : null;
  }, [groups, selectedCat]);

  const visibleGroups = useMemo(() => {
    if (activeCat !== null) return groups.filter((g) => g.id === activeCat);
    if (hasQuery) return groups;
    return [];
  }, [groups, activeCat, hasQuery]);

  const activeItem = useMemo(() => {
    if (rows.length === 1) return rows[0]!;
    if (!selectedId) return null;
    return rows.find((row) => row.id === selectedId) ?? null;
  }, [rows, selectedId]);

  const handleSelectItem = (item: ReferenceData["items"][number], openCat?: boolean) => {
    if (selectedId === item.id && rows.length > 1 && !openCat) {
      setSelectedId(null);
      return;
    }
    if (openCat) {
      setSelectedCat(itemCatGroupId(item.category));
    }
    setSelectedId(item.id);
    requestAnimationFrame(() => {
      spotlightRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const activePassive = activeItem ? itemPassiveLines(activeItem) : [];

  return (
    <>
      {components.length > 0 && (
        <section className="cheat-sheet" aria-label="基礎組件合成速查">
          <div className="cheat-head">
            <h3>基礎組件合成速查</h3>
            {picked.length > 0 && (
              <button type="button" className="quick-chip is-clear" onClick={() => setPicked([])}>
                清除已選（{picked.length}）
              </button>
            )}
          </div>
          <p className="ref-note">點選你手上的基礎組件，立刻查看可合成的成裝與紋章（選 2 件以上優先顯示可直接兩兩合成的項目）。</p>
          <div className="component-picks">
            {components.map((comp) => {
              const on = picked.includes(comp.name);
              return (
                <button
                  key={comp.id}
                  type="button"
                  className={on ? "component-btn is-on" : "component-btn"}
                  aria-pressed={on}
                  onClick={() => toggleComponent(comp.name)}
                >
                  <Icon icon={comp.icon} name={comp.name} />
                  <span>{comp.name}</span>
                </button>
              );
            })}
          </div>
          {craftableMatches.length > 0 && (
            <ul className="cheat-results">
              {craftableMatches.map((item) => (
                <li key={item.id}>
                  <Icon icon={item.icon} name={item.name} />
                  <div>
                    <strong>{item.name}</strong>
                    <p className="cheat-recipe">
                      {item.recipe.map((part, idx) => (
                        <span key={`${part}-${idx}`} className="recipe-part">
                          {compByName.get(part)?.icon && (
                            <img
                              src={`${import.meta.env.BASE_URL}icons/set19/${compByName.get(part)!.icon}`}
                              alt=""
                            />
                          )}
                          {part}
                        </span>
                      ))}
                    </p>
                    <p className="ref-desc">{item.effect ?? "—"}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="trait-filter-bar">
        <p className="ref-note" style={{ margin: 0 }}>
          點選分類按鈕展開裝備圖示牆，點擊單件裝備查看配方、基礎屬性與效果。{data.source.items}
        </p>
        <p className="ref-count">{rows.length} 件</p>
      </div>

      {rows.length === 0 ? (
        <p className="empty">沒有符合的名稱。</p>
      ) : (
        <>
          <div className="item-cat-row" role="group" aria-label="依分類顯示裝備">
            {groups.map((group) => {
              const on = activeCat === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  className={on ? "item-cat-btn is-on" : "item-cat-btn"}
                  data-cat={group.id}
                  aria-pressed={on}
                  onClick={() => setSelectedCat((prev) => (prev === group.id ? null : group.id))}
                >
                  <strong>{group.label}</strong>
                  <small>{group.rows.length} 件</small>
                </button>
              );
            })}
          </div>

          {activeItem && (
            <article className="item-spotlight" ref={spotlightRef} aria-label={`${activeItem.name} 裝備詳情`}>
              <header className="trait-spotlight-head">
                <div className="trait-spotlight-title">
                  <Icon icon={activeItem.icon} name={activeItem.name} />
                  <div>
                    <h3>{activeItem.name}</h3>
                    <span className="ref-fact">
                      {activeItem.category || "裝備"} · 合成：{recipeLabel(activeItem)}
                    </span>
                  </div>
                </div>
                <div className="trait-spotlight-actions">
                  <a
                    className="theme-toggle"
                    href={formatHash({ name: "home", filter: "all", q: activeItem.name })}
                  >
                    含此裝備的陣容
                  </a>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      className="trait-spotlight-close"
                      aria-label="收起裝備詳情"
                      onClick={() => setSelectedId(null)}
                    >
                      ✕
                    </button>
                  )}
                </div>
              </header>

              <div className="item-spotlight-meta">
                {activeItem.recipe.length > 0 && (
                  <div className="item-spotlight-recipe">
                    <span className="item-meta-label">合成配方</span>
                    <div className="item-recipe-chips">
                      {activeItem.recipe.map((part, idx) => {
                        const partObj = compByName.get(part);
                        return partObj ? (
                          <button
                            key={`${part}-${idx}`}
                            type="button"
                            className="item-recipe-chip"
                            onClick={() => handleSelectItem(partObj, true)}
                          >
                            <img src={`${import.meta.env.BASE_URL}icons/set19/${partObj.icon}`} alt="" />
                            <span>{part}</span>
                          </button>
                        ) : (
                          <span key={`${part}-${idx}`} className="item-recipe-chip">
                            {part}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeItem.stats && activeItem.stats.length > 0 && (
                  <div className="item-spotlight-stats">
                    <span className="item-meta-label">基礎屬性</span>
                    <div className="item-stat-pills">
                      {activeItem.stats.map((stat) => (
                        <span key={stat} className="item-stat-pill">
                          {stat}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {activePassive.length > 0 && (
                <div className="item-spotlight-desc">
                  {activePassive.map((line, idx) => (
                    <p key={idx}>{line}</p>
                  ))}
                </div>
              )}
              {(!activeItem.stats || activeItem.stats.length === 0) && activePassive.length === 0 && (
                <p className="ref-desc">—</p>
              )}
            </article>
          )}

          {visibleGroups.length === 0 ? (
            <p className="cost-btn-hint">點選上方裝備分類按鈕即可展開該分類裝備圖示，點擊單件裝備可檢視配方與完整數值。</p>
          ) : (
            visibleGroups.map((group) => (
              <section key={group.id} className="cost-group" aria-labelledby={`item-cat-${group.id}`}>
                {hasQuery && activeCat === null && (
                  <h3 id={`item-cat-${group.id}`} className="ref-subhead">
                    {group.label}（{group.rows.length}）
                  </h3>
                )}
                <div className="item-icon-grid" role="list" aria-label={`${group.label} 裝備列表`}>
                  {group.rows.map((row) => {
                    const selected = activeItem?.id === row.id;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        role="listitem"
                        className={selected ? "item-icon-tile is-selected" : "item-icon-tile"}
                        aria-pressed={selected}
                        onClick={() => handleSelectItem(row)}
                      >
                        <Icon icon={row.icon} name={row.name} />
                        <span className="item-icon-name">{row.name}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </>
      )}
    </>
  );
}

function recipeLabel(row: ReferenceData["items"][number]): string {
  if (row.recipe.length > 0) return row.recipe.join(" + ");
  if (row.recipeNote) return row.recipeNote;
  return "—";
}

function Traits({ data, matches }: { data: ReferenceData; matches: (name: string) => boolean }) {
  const [kind, setKind] = useState<"all" | "multi" | "unique">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const spotlightRef = useRef<HTMLElement>(null);

  const champsByTrait = useMemo(() => {
    const map = new Map<string, ReferenceData["champions"]>();
    for (const champ of data.champions) {
      for (const traitName of champ.traits) {
        const list = map.get(traitName);
        if (list) list.push(champ);
        else map.set(traitName, [champ]);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, "zh-Hant"));
    }
    return map;
  }, [data.champions]);

  const isUniqueTrait = (trait: ReferenceData["traits"][number]) =>
    /UniqueTrait/i.test(trait.id) || (champsByTrait.get(trait.name)?.length ?? 0) <= 1;

  const searched = useMemo(() => data.traits.filter((row) => matches(row.name)), [data.traits, matches]);
  const multiCount = useMemo(() => searched.filter((row) => !isUniqueTrait(row)).length, [searched, champsByTrait]);
  const uniqueCount = searched.length - multiCount;

  const rows = useMemo(() => {
    const filtered = searched.filter((row) => {
      if (kind === "multi") return !isUniqueTrait(row);
      if (kind === "unique") return isUniqueTrait(row);
      return true;
    });
    return [...filtered].sort((a, b) => {
      const uDiff = Number(isUniqueTrait(a)) - Number(isUniqueTrait(b));
      if (uDiff !== 0) return uDiff;
      return a.name.localeCompare(b.name, "zh-Hant");
    });
  }, [searched, kind, champsByTrait]);

  const activeTrait = useMemo(() => {
    if (rows.length === 1) return rows[0]!;
    if (!selectedId) return null;
    return rows.find((row) => row.id === selectedId) ?? null;
  }, [rows, selectedId]);

  const activeChampions = activeTrait ? (champsByTrait.get(activeTrait.name) ?? []) : [];

  const handleSelect = (id: string) => {
    if (selectedId === id && rows.length > 1) {
      setSelectedId(null);
      return;
    }
    setSelectedId(id);
    requestAnimationFrame(() => {
      spotlightRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  return (
    <>
      <p className="ref-note">
        點選任一羈絆圖示查看詳細效果、斷點與所屬英雄（點擊英雄可直接進入角色詳情頁）。{data.source.traits}
      </p>
      <div className="trait-filter-bar">
        <div className="filters" role="group" aria-label="羈絆類型篩選">
          <button type="button" className={kind === "all" ? "is-on" : ""} onClick={() => setKind("all")}>
            全部 <small>{searched.length}</small>
          </button>
          <button type="button" className={kind === "multi" ? "is-on" : ""} onClick={() => setKind("multi")}>
            一般羈絆 <small>{multiCount}</small>
          </button>
          <button type="button" className={kind === "unique" ? "is-on" : ""} onClick={() => setKind("unique")}>
            專屬羈絆 <small>{uniqueCount}</small>
          </button>
        </div>
        <p className="ref-count">{rows.length} 個</p>
      </div>

      {activeTrait && (
        <article className="trait-spotlight" ref={spotlightRef} aria-label={`${activeTrait.name} 羈絆詳情`}>
          <header className="trait-spotlight-head">
            <div className="trait-spotlight-title">
              <Icon icon={activeTrait.icon} name={activeTrait.name} hex />
              <div>
                <h3>{activeTrait.name}</h3>
                <span className="ref-fact">
                  {isUniqueTrait(activeTrait) ? "專屬羈絆" : "一般羈絆"} · {activeChampions.length} 名英雄
                </span>
              </div>
            </div>
            <div className="trait-spotlight-actions">
              <a
                className="theme-toggle"
                href={formatHash({ name: "home", filter: "all", q: activeTrait.name })}
              >
                含此羈絆的陣容
              </a>
              {rows.length > 1 && (
                <button
                  type="button"
                  className="trait-spotlight-close"
                  aria-label="收起羈絆詳情"
                  onClick={() => setSelectedId(null)}
                >
                  ✕
                </button>
              )}
            </div>
          </header>

          <div className="trait-spotlight-body">
            <div className="trait-spotlight-section">
              <h4>羈絆效果與斷點</h4>
              {activeTrait.effect && <p className="ref-desc">{activeTrait.effect}</p>}
              {activeTrait.breakpoints && activeTrait.breakpoints.length > 0 ? (
                <table className="reward-table">
                  <thead>
                    <tr>
                      <th scope="col">斷點</th>
                      <th scope="col">效果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeTrait.breakpoints.map((breakpoint) => (
                      <tr key={breakpoint.level}>
                        <td>{breakpoint.level}</td>
                        <td>{breakpoint.effect}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="ref-fact">此羈絆沒有額外斷點表。</p>
              )}
            </div>

            <div className="trait-spotlight-section">
              <h4>所屬英雄（{activeChampions.length}）</h4>
              {activeChampions.length === 0 ? (
                <p className="ref-fact">無對應英雄。</p>
              ) : (
                <ul className="trait-champ-grid">
                  {activeChampions.map((champ) => (
                    <li key={champ.id}>
                      <a
                        className="trait-champ-card"
                        href={formatHash({ name: "champion", id: champ.id })}
                        title={`查看 ${champ.name}（${champ.cost} 費）角色詳情`}
                      >
                        <span className="trait-champ-avatar" data-cost={champ.cost}>
                          <Portrait icon={champ.icon} name={champ.name} />
                        </span>
                        <span className="trait-champ-name">{champ.name}</span>
                        <span className="trait-champ-cost">{champ.cost} 費</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </article>
      )}

      {rows.length === 0 ? (
        <p className="empty">沒有符合的名稱。</p>
      ) : (
        <div className="trait-icon-grid" role="list" aria-label="羈絆圖示列表">
          {rows.map((row) => {
            const selected = activeTrait?.id === row.id;
            return (
              <button
                key={row.id}
                type="button"
                className={selected ? "trait-icon-tile is-selected" : "trait-icon-tile"}
                aria-pressed={selected}
                title={row.name}
                onClick={() => handleSelect(row.id)}
              >
                <Icon icon={row.icon} name={row.name} hex />
                <span className="trait-icon-name">{row.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

const AUGMENT_TIERS = [
  { id: "白銀", label: "銀色" },
  { id: "黃金", label: "金色" },
  { id: "棱彩", label: "彩色" },
] as const;

function Augments({
  data,
  matches,
  hasQuery,
}: {
  data: ReferenceData;
  matches: (name: string) => boolean;
  hasQuery: boolean;
}) {
  const [selectedTier, setSelectedTier] = useState<string | null>(null);
  const rows = useMemo(() => data.augments.filter((row) => matches(row.name)), [data.augments, matches]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of rows) {
      const key = row.tier ?? "";
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const visibleRows = useMemo(() => {
    if (selectedTier) return rows.filter((row) => row.tier === selectedTier);
    if (hasQuery) return rows;
    return [];
  }, [rows, selectedTier, hasQuery]);

  return (
    <>
      <p className="ref-note">{data.source.augments}</p>
      <p className="ref-count">{rows.length} 個</p>
      {rows.length === 0 ? (
        <p className="empty">沒有符合的名稱。</p>
      ) : (
        <>
          <div className="aug-tier-row" role="group" aria-label="依階級顯示強化符文">
            {AUGMENT_TIERS.map((tier) => {
              const count = counts.get(tier.id) ?? 0;
              const on = selectedTier === tier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  className={on ? "aug-tier-btn is-on" : "aug-tier-btn"}
                  data-tier={tier.id}
                  aria-pressed={on}
                  onClick={() => setSelectedTier((prev) => (prev === tier.id ? null : tier.id))}
                >
                  <strong>{tier.label}</strong>
                  <small>{count} 個</small>
                </button>
              );
            })}
          </div>

          {visibleRows.length === 0 ? (
            <p className="cost-btn-hint">點選上方「銀色／金色／彩色」按鈕即可展開該階級強化符文。</p>
          ) : (
            <ul className="ref-list prose">
              {visibleRows.map((row) => (
                <li key={row.id}>
                  <Icon icon={row.icon} name={row.name} />
                  <div>
                    <strong>{row.name}</strong>
                    <span className="tier-badge" data-tier={row.tier ?? ""}>
                      {row.tier ?? "—"}
                    </span>
                    {row.rounds ? <span className="ref-fact">回合 {row.rounds}</span> : null}
                    <p className="ref-desc">{row.description || "—"}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

function TrueDamage({ table }: { table: ReferenceData["trueDamageRewards"] }) {
  const currency = table.currency || "閃光";
  const groups = useMemo(() => {
    const order: string[] = [];
    const grouped = new Map<string, string[][]>();
    for (const row of table.rows) {
      const threshold = row[0] ?? "";
      const list = grouped.get(threshold);
      if (list) list.push(row);
      else {
        grouped.set(threshold, [row]);
        order.push(threshold);
      }
    }
    return order.map((threshold) => ({ threshold, rows: grouped.get(threshold) ?? [] }));
  }, [table.rows]);
  return (
    <>
      <p className="ref-mark">
        <Icon icon={table.traitIcon} name={table.traitName} hex />
        <span>{table.traitName}</span>
      </p>
      <p className="ref-note">{table.note}</p>
      <p className="ref-count">貨幣：{currency}</p>
      {groups.length === 0 ? (
        <p className="empty">這張表還沒有列。</p>
      ) : (
        groups.map((group) => (
          <section key={group.threshold} className="reward-block" id={`flash-${group.threshold}`}>
            <h3>
              {group.threshold} {currency}
            </h3>
            <table className="reward-table">
              <thead>
                <tr>
                  <th scope="col">機率</th>
                  <th scope="col">獎勵</th>
                </tr>
              </thead>
              <tbody>
                {group.rows.map((row, index) => (
                  <tr key={index}>
                    <td>{row[1]}</td>
                    <td>{row[2]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))
      )}
    </>
  );
}

function RewardSections({ table }: { table: ReferenceData["augmentRewards"] }) {
  const sections = table.sections ?? [];
  return (
    <>
      <p className="ref-note">{table.note}</p>
      {sections.length > 0 && (
        <nav className="reward-jump" aria-label="表內分類">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => document.getElementById(`reward-${section.id}`)?.scrollIntoView({ block: "start" })}
            >
              {section.title}
            </button>
          ))}
        </nav>
      )}
      {sections.map((section) => (
        <section key={section.id} id={`reward-${section.id}`} className="reward-block">
          <h3>{section.title}</h3>
          {section.note && <p className="ref-note">{section.note}</p>}
          {section.lists.map((list) => (
            <div key={list.heading}>
              <h4>{list.heading}</h4>
              <p>{list.items.join("、")}</p>
            </div>
          ))}
          {section.groups.map((group) => (
            <div key={`${section.id}-${group.heading}`}>
              {group.heading && <h4>{group.heading}</h4>}
              <table className="reward-table">
                <thead>
                  <tr>
                    {group.columns.map((column) => (
                      <th key={column} scope="col">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row, index) => (
                    <tr key={index}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

function Icon({ icon, name, hex = false }: { icon: string; name: string; hex?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [icon]);
  if (!icon || failed) return <span className={hex ? "ref-icon hex" : "ref-icon"}>{name.slice(0, 1)}</span>;
  return (
    <img
      className={hex ? "ref-icon hex" : "ref-icon"}
      src={`${import.meta.env.BASE_URL}icons/set19/${icon}`}
      alt=""
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

function OddsSection() {
  const [level, setLevel] = useState(8);
  const [cost, setCost] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [copiesNeeded, setCopiesNeeded] = useState(3);
  const [gold, setGold] = useState(50);
  const [copiesTaken, setCopiesTaken] = useState(0);

  const result = useMemo(
    () => rollHitProbability({ level, cost, copiesNeeded, gold, copiesTaken }),
    [level, cost, copiesNeeded, gold, copiesTaken],
  );

  return (
    <div className="odds-page">
      <section className="odds-calc-card">
        <h3>S19 互動刷牌機率計算器</h3>
        <p className="ref-note">依 Set 19 官方商店機率與牌庫張數，精算花指定金幣刷出目標張數的成功機率。</p>
        <div className="odds-controls">
          <label>
            <span>玩家等級</span>
            <select value={level} onChange={(e) => setLevel(Number(e.target.value))}>
              {SET19_SHOP_ODDS.filter((r) => r.level >= 3).map((r) => (
                <option key={r.level} value={r.level}>
                  Lv.{r.level}{r.note ? `（${r.note}）` : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>目標英雄費用</span>
            <select value={cost} onChange={(e) => setCost(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}>
              {[1, 2, 3, 4, 5].map((c) => (
                <option key={c} value={c}>{c} 費</option>
              ))}
            </select>
          </label>
          <label>
            <span>需要張數</span>
            <input type="number" min={1} max={9} value={copiesNeeded} onChange={(e) => setCopiesNeeded(Number(e.target.value) || 1)} />
          </label>
          <label>
            <span>預算金幣</span>
            <input type="number" min={2} max={160} step={2} value={gold} onChange={(e) => setGold(Number(e.target.value) || 0)} />
          </label>
          <label>
            <span>場上已抽走同卡</span>
            <input type="number" min={0} max={29} value={copiesTaken} onChange={(e) => setCopiesTaken(Number(e.target.value) || 0)} />
          </label>
        </div>
        <div className="odds-results">
          <div>
            <small>刷出至少 {copiesNeeded} 張機率</small>
            <strong>{(result.hitAtLeastTarget * 100).toFixed(1)}%</strong>
          </div>
          <div>
            <small>可刷新次數</small>
            <strong>{result.rolls} 次（{result.slots} 格）</strong>
          </div>
          <div>
            <small>期望抽到張數</small>
            <strong>{result.expectedCopies.toFixed(2)} 張</strong>
          </div>
          <div>
            <small>平均每張花費</small>
            <strong>{result.expectedGoldPerCopy ? `${result.expectedGoldPerCopy.toFixed(1)} 金` : "—"}</strong>
          </div>
        </div>
      </section>

      <section className="odds-tables-grid">
        <div className="odds-table-box">
          <h3>Set 19 商店各費機率（Lv.1–11）</h3>
          <table className="odds-table">
            <thead>
              <tr>
                <th>等級</th>
                <th>1 費</th>
                <th>2 費</th>
                <th>3 費</th>
                <th>4 費</th>
                <th>5 費</th>
              </tr>
            </thead>
            <tbody>
              {SET19_SHOP_ODDS.map((row) => (
                <tr key={row.level} className={row.level === level ? "is-highlight" : ""}>
                  <td>Lv.{row.level}</td>
                  {row.odds.map((pct, i) => (
                    <td key={i}>{pct > 0 ? `${pct}%` : "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="odds-table-box">
          <h3>牌庫張數（含 7 費）與升等經驗</h3>
          <table className="odds-table">
            <thead>
              <tr>
                <th>費用</th>
                <th>單卡張數</th>
                <th>英雄數</th>
                <th>牌庫總數</th>
              </tr>
            </thead>
            <tbody>
              {SET19_POOL_SIZES.map((row) => (
                <tr key={row.cost} className={row.cost === cost ? "is-highlight" : ""}>
                  <td>{row.cost} 費</td>
                  <td>{row.bagSize}</td>
                  <td>{row.uniqueChampions}</td>
                  <td>{row.totalInPool}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <table className="odds-table" style={{ marginTop: 12 }}>
            <thead>
              <tr>
                <th>升等階段</th>
                <th>所需經驗</th>
              </tr>
            </thead>
            <tbody>
              {SET19_LEVEL_XP.map((row) => (
                <tr key={row.from}>
                  <td>Lv.{row.from} → Lv.{row.to}</td>
                  <td>{row.xp} XP</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
