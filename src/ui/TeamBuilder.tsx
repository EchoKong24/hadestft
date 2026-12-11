import { useEffect, useMemo, useState } from "react";
import {
  COLLAB_GROUPS,
  SONA_NAME,
  collabPicks,
  distinguishingChampions,
  matchingGroups,
} from "../domain/collab";
import {
  computeBuilderTraits,
  formatBuilderUnits,
  parseBuilderUnits,
  type BuilderUnit,
} from "../domain/guide";
import type { ReferenceData } from "../domain/reference";
import { decodePlannerCode, encodeHadesCode, encodeRiotPlannerCode } from "../domain/plannerCode";
import { formatHash } from "../state";
import { Portrait } from "./Portrait";
import { TraitColumn } from "./TraitColumn";

const ROWS = [0, 1, 2, 3];
function champLabel(champ: { id: string; name: string; traits: string[] }): string {
  if (champ.name !== "阿卡莉") return champ.name;
  if (champ.id.includes("TrueDamage") || champ.traits.includes("True Damage")) return "阿卡莉 (TD)";
  if (champ.id.includes("KDA") || champ.traits.includes("K/DA")) return "阿卡莉 (K/DA)";
  return champ.name;
}
const COLS = [0, 1, 2, 3, 4, 5, 6];
const COSTS = [1, 2, 3, 4, 5, 7];
const ITEM_CATS = ["普通裝備", "轉職紋章", "奧恩神器與特殊裝備", "光明裝備"] as const;

type LoadState =
  | { status: "loading" }
  | { status: "ready"; data: ReferenceData }
  | { status: "error"; message: string };

export function TeamBuilder({
  encoded,
  collab = [],
  onChange,
}: {
  encoded: string;
  collab?: string[];
  onChange: (nextEncoded: string, nextCollab?: string[]) => void;
}) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>(null);
  const [panelTab, setPanelTab] = useState<"champions" | "items">("champions");
  const [query, setQuery] = useState("");
  const [costFilter, setCostFilter] = useState<number | "collab" | null>(null);
  const [collabSelected, setCollabSelected] = useState<string[]>(collab);
  const [codeCopied, setCodeCopied] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");

  useEffect(() => {
    setCollabSelected(collab);
  }, [collab.join(",")]);
  const [itemCat, setItemCat] = useState<string>("普通裝備");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}data/reference.json`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as ReferenceData;
      })
      .then((data) => setState({ status: "ready", data }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ status: "error", message: "讀不到 Set 19 英雄資料。" });
      });
    return () => controller.abort();
  }, []);

  const placed = useMemo(() => parseBuilderUnits(encoded), [encoded]);
  const byCell = useMemo(
    () => new Map(placed.map((unit) => [`${unit.row}:${unit.col}`, unit])),
    [placed],
  );

  const picks = useMemo(() => collabPicks(collabSelected), [collabSelected]);
  const remainingGroups = useMemo(() => matchingGroups(picks), [picks]);
  const lockedGroup = remainingGroups.length === 1 ? remainingGroups[0] : undefined;
  const splitClues = useMemo(
    () => (remainingGroups.length > 1 ? distinguishingChampions(remainingGroups, picks) : []),
    [remainingGroups, picks],
  );
  const activeCollabNames = useMemo(() => {
    if (lockedGroup) return [SONA_NAME, ...lockedGroup.champions];
    if (picks.length > 0) return [SONA_NAME, ...picks];
    return [SONA_NAME];
  }, [lockedGroup, picks]);

  const selectedUnit = selectedCell ? byCell.get(`${selectedCell.row}:${selectedCell.col}`) : undefined;

  const updateUnits = (next: BuilderUnit[], nextCollab: string[] = collabSelected) => {
    setCopied(false);
    onChange(formatBuilderUnits(next), nextCollab);
  };

  const placeChampion = (champId: string) => {
    let target = selectedCell;
    if (!target || byCell.has(`${target.row}:${target.col}`)) {
      target = null;
      for (const row of ROWS) {
        for (const col of COLS) {
          if (!byCell.has(`${row}:${col}`)) {
            target = { row, col };
            break;
          }
        }
        if (target) break;
      }
    }
    if (!target) return;
    const filtered = placed.filter((u) => !(u.row === target!.row && u.col === target!.col));
    updateUnits([...filtered, { id: champId, row: target.row, col: target.col, stars: 2 }]);
    setSelectedCell(target);
  };

  const clickHex = (row: number, col: number) => {
    setSelectedCell({ row, col });
  };

  const cycleSelectedStar = () => {
    if (!selectedUnit) return;
    const nextStars = (selectedUnit.stars === 3 ? 1 : selectedUnit.stars + 1) as 1 | 2 | 3;
    updateUnits(
      placed.map((u) =>
        u.row === selectedUnit.row && u.col === selectedUnit.col ? { ...u, stars: nextStars } : u,
      ),
    );
  };

  const equipItem = (itemId: string) => {
    if (!selectedUnit) return;
    const current = selectedUnit.items ?? [];
    if (current.length >= 3) return;
    updateUnits(
      placed.map((u) =>
        u.row === selectedUnit.row && u.col === selectedUnit.col
          ? { ...u, items: [...current, itemId] }
          : u,
      ),
    );
  };

  const unequipItem = (itemIndex: number) => {
    if (!selectedUnit) return;
    const current = selectedUnit.items ?? [];
    const nextItems = current.filter((_, idx) => idx !== itemIndex);
    updateUnits(
      placed.map((u) =>
        u.row === selectedUnit.row && u.col === selectedUnit.col
          ? { ...u, items: nextItems.length > 0 ? nextItems : undefined }
          : u,
      ),
    );
  };

  const removeHex = (row: number, col: number) => {
    updateUnits(placed.filter((u) => !(u.row === row && u.col === col)));
    if (selectedCell?.row === row && selectedCell?.col === col) setSelectedCell(null);
  };

  const toggleCollabPick = (name: string) => {
    const next = collabSelected.includes(name)
      ? collabSelected.filter((x) => x !== name)
      : [...collabSelected, name];
    setCollabSelected(next);
    updateUnits(placed, next);
  };

  const resetCollabPicks = () => {
    setCollabSelected([]);
    updateUnits(placed, []);
  };

  const copyShareUrl = async () => {
    const url = new URL(window.location.href);
    url.hash = formatHash({ name: "builder", u: formatBuilderUnits(placed), collab: picks });
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
    } catch {
      window.prompt("複製陣容分享連結", url.toString());
    }
  };

  if (state.status === "loading") return <main className="builder-page"><p className="empty">正在載入 Set 19 英雄與裝備資料。</p></main>;
  if (state.status === "error") return <main className="builder-page"><p className="empty">{state.message}</p></main>;

  const { data } = state;
  const champById = new Map(data.champions.map((champ) => [champ.id, champ]));
  const champByName = new Map(data.champions.map((champ) => [champ.name, champ]));
  const itemById = new Map(data.items.map((item) => [item.id, item]));
  const traits = computeBuilderTraits(placed, data, activeCollabNames);
  const selectedChamp = selectedUnit ? champById.get(selectedUnit.id) : undefined;

  const collabPoolNames = new Set(
    lockedGroup
      ? [SONA_NAME, ...lockedGroup.champions]
      : [SONA_NAME, ...remainingGroups.flatMap((g) => g.champions)],
  );
  const allCollabClues = [...new Set(COLLAB_GROUPS.flatMap((g) => g.champions))].sort(
    (a, b) => (champByName.get(a)?.cost ?? 9) - (champByName.get(b)?.cost ?? 9) || a.localeCompare(b, "zh-Hant"),
  );

  const needle = query.trim().toLocaleLowerCase("zh-Hant");
  const roster = data.champions.filter((champ) => {
    if (costFilter === "collab") {
      if (!collabPoolNames.has(champ.name)) return false;
    } else if (costFilter !== null && champ.cost !== costFilter) {
      return false;
    }
    if (!needle) return true;
    return (
      champ.name.toLocaleLowerCase("zh-Hant").includes(needle) ||
      champ.traits.some((t) => t.toLocaleLowerCase("zh-Hant").includes(needle))
    );
  });

  const equipItems = data.items.filter((item) => {
    if (item.category !== itemCat) return false;
    if (!needle) return true;
    return (
      item.name.toLocaleLowerCase("zh-Hant").includes(needle) ||
      (item.effect ?? "").toLocaleLowerCase("zh-Hant").includes(needle)
    );
  });

  return (
    <main className="builder-page">
      <header className="data-head">
        <h1>陣容模擬器</h1>
        <p>點選下方英雄放上六角棋盤；點擊已上場英雄可裝裝備（最多 3 件）、切星級或移除，右鍵可直接移除。費用篩選旁可切換「合作」鎖定當局 40 組之一並即時算進合作羈絆。</p>
      </header>

      <div className="builder-layout is-single">
        <section className="stage-board">
          <div className="builder-toolbar">
            <span className="ref-count">
              已上場 {placed.length} 名
              {lockedGroup ? ` · 合作第 ${lockedGroup.id} 組` : picks.length > 0 ? ` · 合作剩 ${remainingGroups.length} 組` : ""}
            </span>
            <div className="builder-actions">
              <button
                type="button"
                className="theme-toggle"
                disabled={placed.length === 0}
                onClick={() => {
                  const riotCode = encodeRiotPlannerCode(placed.map((u) => u.id));
                  const code = riotCode ?? encodeHadesCode(placed, picks);
                  void navigator.clipboard.writeText(code).then(
                    () => {
                      setCodeCopied(true);
                      window.setTimeout(() => setCodeCopied(false), 1800);
                    },
                    () => {
                      window.prompt("複製陣容代碼", code);
                    },
                  );
                }}
              >
                {codeCopied ? "已複製陣容代碼" : "複製陣容代碼"}
              </button>
              <button type="button" className="theme-toggle" onClick={() => setImportOpen((v) => !v)}>
                {importOpen ? "關閉匯入" : "匯入代碼"}
              </button>
              <button type="button" className="theme-toggle" onClick={() => void copyShareUrl()}>
                {copied ? "已複製分享連結" : "複製分享連結"}
              </button>
              <button
                type="button"
                className="theme-toggle"
                disabled={placed.length === 0}
                onClick={() => {
                  updateUnits([]);
                  setSelectedCell(null);
                }}
              >
                清空棋盤
              </button>
            </div>
          </div>

          {importOpen && (
            <div className="planner-import-bar">
              <input
                className="ref-search"
                type="text"
                value={importText}
                placeholder="貼上 HADES19:... 或遊戲規劃器代碼（02...TFTSet19）"
                onChange={(e) => {
                  setImportText(e.target.value);
                  setImportError("");
                }}
              />
              <button
                type="button"
                className="theme-toggle"
                onClick={() => {
                  const parsed = decodePlannerCode(importText);
                  if (!parsed) {
                    setImportError("無法識別代碼格式，請確認是否為 Hades 陣容代碼或已支援的 Set 19 規劃碼。");
                    return;
                  }
                  onChange(formatBuilderUnits(parsed.units), parsed.collab);
                  setCollabSelected(parsed.collab);
                  setImportText("");
                  setImportOpen(false);
                }}
              >
                套用代碼
              </button>
              {importError && <p className="ref-note" style={{ color: "#ef4444", margin: 0 }}>{importError}</p>}
            </div>
          )}

          <div className="board-with-traits">
            <TraitColumn
              traits={traits}
              emptyText="放上英雄後會即時顯示羈絆（含轉職紋章與合作組）。"
            />
            <div className="hex-wrap">
              <p className="hex-facing">敵方方向 ▲</p>
              <div className="hex-board" role="grid" aria-label="互動 4x7 六角棋盤">
                {ROWS.map((row) => (
                  <div key={row} className={row % 2 === 1 ? "hex-row is-offset" : "hex-row"}>
                    {COLS.map((col) => {
                      const unit = byCell.get(`${row}:${col}`);
                      const champ = unit ? champById.get(unit.id) : undefined;
                      const isTarget = selectedCell?.row === row && selectedCell?.col === col;
                      const unitItemsText = (unit?.items ?? [])
                        .map((id) => itemById.get(id)?.name ?? id)
                        .join("、");
                      const cellTitle = champ
                        ? `${champLabel(champ)} ${unit!.stars}★${unitItemsText ? ` · ${unitItemsText}` : ""}`
                        : `第${row + 1}排第${col + 1}格`;
                      return (
                        <button
                          key={`${row}:${col}`}
                          type="button"
                          className={`hex-slot hex-btn${isTarget ? " is-target" : ""}`}
                          title={cellTitle}
                          aria-label={champ ? `${champLabel(champ)} ${unit!.stars}星，點擊選取裝裝備或調整` : `第${row + 1}排第${col + 1}格`}
                          onClick={() => clickHex(row, col)}
                          onContextMenu={(event) => {
                            event.preventDefault();
                            removeHex(row, col);
                          }}
                        >
                          <div className={champ ? "hex is-filled" : "hex"} data-cost={champ?.cost}>
                            {champ && <Portrait icon={champ.icon} name={champ.name} />}
                          </div>
                          {champ && <span className="star">{unit!.stars}★</span>}
                          {unit?.items && unit.items.length > 0 && (
                            <span className="hex-mini-items">
                              {unit.items.map((itemId, idx) => {
                                const item = itemById.get(itemId);
                                return item?.icon ? (
                                  <img
                                    key={`${itemId}-${idx}`}
                                    src={`${import.meta.env.BASE_URL}icons/set19/${item.icon}`}
                                    alt={item.name}
                                    title={item.name}
                                  />
                                ) : null;
                              })}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {selectedUnit && selectedChamp ? (
            <div className="selected-unit-bar">
              <div className="selected-unit-info">
                <div className="set-portrait">
                  <Portrait icon={selectedChamp.icon} name={selectedChamp.name} />
                </div>
                <div>
                  <strong>{champLabel(selectedChamp)}</strong>
                  <span className="ref-fact"> {selectedUnit.stars}★ · 裝備 {(selectedUnit.items ?? []).length}/3</span>
                </div>
              </div>
              <div className="selected-unit-items">
                {[0, 1, 2].map((slot) => {
                  const itemId = selectedUnit.items?.[slot];
                  const item = itemId ? itemById.get(itemId) : undefined;
                  return item ? (
                    <button
                      key={slot}
                      type="button"
                      className="equipped-slot is-filled"
                      title={`點擊卸下 ${item.name}`}
                      onClick={() => unequipItem(slot)}
                    >
                      {item.icon ? (
                        <img src={`${import.meta.env.BASE_URL}icons/set19/${item.icon}`} alt={item.name} />
                      ) : (
                        <span>{item.name.slice(0, 1)}</span>
                      )}
                    </button>
                  ) : (
                    <button
                      key={slot}
                      type="button"
                      className="equipped-slot"
                      title="切換到裝備分頁幫此英雄裝裝備"
                      onClick={() => setPanelTab("items")}
                    >
                      +
                    </button>
                  );
                })}
              </div>
              <div className="builder-actions">
                <button type="button" className="quick-chip" onClick={cycleSelectedStar}>
                  切換星級 ({selectedUnit.stars}★)
                </button>
                <button
                  type="button"
                  className="quick-chip"
                  onClick={() => setPanelTab(panelTab === "items" ? "champions" : "items")}
                >
                  {panelTab === "items" ? "回英雄列" : "裝裝備"}
                </button>
                <button
                  type="button"
                  className="quick-chip is-clear"
                  onClick={() => removeHex(selectedUnit.row, selectedUnit.col)}
                >
                  移除
                </button>
              </div>
            </div>
          ) : (
            <p className="builder-hint">點擊棋盤上的英雄即可裝裝備（最多 3 件）或切換星級。</p>
          )}
        </section>
      </div>

      <section className="builder-roster">
        <div className="window-bar">
          <div className="filters" role="tablist" aria-label="模擬器選取分類">
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === "champions"}
              className={panelTab === "champions" ? "is-on" : ""}
              onClick={() => {
                setPanelTab("champions");
                setQuery("");
              }}
            >
              英雄
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === "items"}
              className={panelTab === "items" ? "is-on" : ""}
              onClick={() => {
                setPanelTab("items");
                setQuery("");
              }}
            >
              裝備
            </button>
          </div>

          {panelTab === "champions" ? (
            <div className="filters" role="group" aria-label="依費用或合作篩選">
              <button
                type="button"
                className={costFilter === null ? "is-on" : ""}
                onClick={() => setCostFilter(null)}
              >
                全部
              </button>
              {COSTS.map((cost) => (
                <button
                  key={cost}
                  type="button"
                  className={costFilter === cost ? "is-on" : ""}
                  onClick={() => setCostFilter(costFilter === cost ? null : cost)}
                >
                  {cost} 費
                </button>
              ))}
              <button
                type="button"
                className={costFilter === "collab" ? "is-on" : ""}
                onClick={() => setCostFilter(costFilter === "collab" ? null : "collab")}
              >
                合作{lockedGroup ? ` #${lockedGroup.id}` : ""}
              </button>
            </div>
          ) : (
            <div className="filters" role="group" aria-label="依裝備分類篩選">
              {ITEM_CATS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={itemCat === cat ? "is-on" : ""}
                  onClick={() => setItemCat(cat)}
                >
                  {cat === "奧恩神器與特殊裝備" ? "神器" : cat}
                </button>
              ))}
            </div>
          )}

          <input
            className="ref-search"
            type="search"
            value={query}
            placeholder={panelTab === "champions" ? "搜尋英雄或羈絆" : "搜尋裝備名稱或效果"}
            aria-label={panelTab === "champions" ? "搜尋模擬器英雄" : "搜尋模擬器裝備"}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        {panelTab === "champions" && costFilter === "collab" && (
          <div className="builder-collab-box">
            <div className="builder-collab-head">
              <p className="ref-note">
                {lockedGroup
                  ? `已鎖定第 ${lockedGroup.id} 組合作（索娜固定算進合作）：${lockedGroup.champions.join("、")}。放上棋盤會自動計入合作羈絆。`
                  : remainingGroups.length === 0
                    ? "這幾個英雄不在同一組，請取消其中一個。"
                    : `點選這局商店看過的合作英雄縮小範圍（還有 ${remainingGroups.length} 組；索娜固定有合作，不能當線索）。`}
              </p>
              {picks.length > 0 && (
                <button type="button" className="quick-chip is-clear" onClick={resetCollabPicks}>
                  重設合作
                </button>
              )}
            </div>
            <div className="collab-picks">
              {(picks.length > 0 && splitClues.length > 0
                ? [...picks, ...splitClues.map((s) => s.name)]
                : allCollabClues
              ).map((name) => {
                const on = picks.includes(name);
                const champ = champByName.get(name);
                return (
                  <button
                    key={name}
                    type="button"
                    className={on ? "is-on" : ""}
                    aria-pressed={on}
                    onClick={() => toggleCollabPick(name)}
                  >
                    {champ ? <Portrait icon={champ.icon} name={name} /> : null}
                    <span>{name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {panelTab === "champions" ? (
          <div className="roster-grid">
            {roster.map((champ) => {
              const isCollabMember = activeCollabNames.includes(champ.name);
              return (
                <button
                  key={champ.id}
                  type="button"
                  className={isCollabMember ? "roster-unit is-collab-unit" : "roster-unit"}
                  data-cost={champ.cost}
                  onClick={() => placeChampion(champ.id)}
                  title={`${champ.name}（${champ.cost}費 · ${champ.traits.join(" / ")}${isCollabMember ? " / 合作" : ""}）`}
                >
                  <Portrait icon={champ.icon} name={champ.name} />
                  <span>{champLabel(champ)}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="builder-items-wrap">
            {!selectedUnit && (
              <p className="builder-hint">先點擊棋盤上的一名英雄，再點下方裝備即可幫他穿上（最多 3 件）。</p>
            )}
            <div className="roster-grid item-picker-grid">
              {equipItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="roster-unit item-pick-btn"
                  disabled={!selectedUnit || (selectedUnit.items?.length ?? 0) >= 3}
                  onClick={() => equipItem(item.id)}
                  title={`${item.name}${item.effect ? `\n${item.effect}` : ""}`}
                >
                  {item.icon ? (
                    <img src={`${import.meta.env.BASE_URL}icons/set19/${item.icon}`} alt={item.name} />
                  ) : (
                    <span className="ref-icon">{item.name.slice(0, 1)}</span>
                  )}
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
