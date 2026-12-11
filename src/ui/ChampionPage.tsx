import { useEffect, useMemo, useState } from "react";
import { COLLAB_GROUPS, SONA_NAME } from "../domain/collab";
import { FORECAST_PATCH, PATCH_19_1C } from "../domain/forecast";
import { itemLabelMap, resolveItem } from "../domain/liveBoard";
import type { ReferenceChampion, ReferenceData } from "../domain/reference";
import { unlockConditionFor } from "../domain/unlocks";
import type { ViewComp } from "../domain/view";
import { formatHash, readStoredFilter } from "../state";
import { CompCard } from "./CompCard";
import { Portrait } from "./Portrait";
import { UnlockText } from "./UnlockText";

type RefState =
  | { status: "loading" }
  | { status: "ready"; data: ReferenceData }
  | { status: "error"; message: string };

function findChampion(champions: readonly ReferenceChampion[], needle: string): ReferenceChampion | undefined {
  const clean = needle.trim();
  if (!clean) return undefined;
  const lower = clean.toLocaleLowerCase("zh-Hant");
  return (
    champions.find((c) => c.id === clean) ??
    champions.find((c) => c.id.toLocaleLowerCase("zh-Hant") === lower) ??
    champions.find((c) => c.name === clean) ??
    champions.find((c) => c.name.toLocaleLowerCase("zh-Hant") === lower)
  );
}

export function ChampionPage({
  championId,
  ranked,
  onTitle,
}: {
  championId: string;
  ranked: ViewComp[] | null;
  onTitle?: (name: string | null) => void;
}) {
  const [state, setState] = useState<RefState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}data/reference.json`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as ReferenceData;
      })
      .then((data) => {
        if (!data?.champions) throw new Error("資料格式不完整");
        setState({ status: "ready", data });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ status: "error", message: "讀不到英雄參考資料。" });
      });
    return () => controller.abort();
  }, []);

  const champion = useMemo(
    () => (state.status === "ready" ? findChampion(state.data.champions, championId) : undefined),
    [state, championId],
  );

  useEffect(() => {
    onTitle?.(champion?.name ?? null);
  }, [champion?.name, onTitle]);

  const itemMap = useMemo(
    () => (state.status === "ready" ? itemLabelMap(state.data.items) : new Map()),
    [state],
  );

  const traitIcons = useMemo(() => {
    const map = new Map<string, string>();
    if (state.status === "ready") {
      for (const trait of state.data.traits) {
        if (trait.name && trait.icon) map.set(trait.name, trait.icon);
      }
    }
    return map;
  }, [state]);

  const unlockInfo = useMemo(() => {
    if (!champion) return undefined;
    if (champion.unlock) {
      return { level: champion.unlockLevel ?? null, condition: champion.unlock };
    }
    return unlockConditionFor({ id: champion.id, name: champion.name }, champion.traits);
  }, [champion]);

  const patchNotes = useMemo(() => {
    if (!champion) return [];
    return PATCH_19_1C.filter((note) => {
      if (note.unassigned) return false;
      if (note.championIds?.length) {
        return note.championIds.includes(champion.id);
      }
      return Boolean(note.champions?.includes(champion.name));
    });
  }, [champion]);

  const collabMatches = useMemo(() => {
    if (!champion || champion.name === SONA_NAME) return [];
    return COLLAB_GROUPS.filter((group) => group.champions.includes(champion.name));
  }, [champion]);

  const { carryComps, flexComps, topItems } = useMemo(() => {
    if (!champion || !ranked) {
      return { carryComps: [] as ViewComp[], flexComps: [] as ViewComp[], topItems: [] as { name: string; icon: string | null; count: number }[] };
    }
    const carryList: ViewComp[] = [];
    const flexList: ViewComp[] = [];
    const itemCounts = new Map<string, { name: string; icon: string | null; count: number }>();

    const addItem = (raw: string, weight: number) => {
      const resolved = resolveItem(raw, itemMap);
      const key = resolved.name;
      const existing = itemCounts.get(key);
      if (existing) existing.count += weight;
      else itemCounts.set(key, { name: resolved.name, icon: resolved.icon, count: weight });
    };

    for (const view of ranked) {
      const comp = view.comp;
      const isPrimaryCarry = comp.carry.id === champion.id;
      const isMergedSubCarry = Boolean(
        comp.mergedVariants?.some((variant) => variant.carryId === champion.id),
      );
      const boardUnit =
        comp.board.find((unit) => unit.id === champion.id) ??
        comp.board.find((unit) => unit.name === champion.name && !/Akali/i.test(champion.id));

      if (isPrimaryCarry) {
        carryList.push(view);
        for (const entry of comp.carryItems.slice(0, 6)) {
          addItem(entry.name, Math.max(1, Math.round(entry.rate * 10)));
        }
      } else if (boardUnit || isMergedSubCarry) {
        flexList.push(view);
      }

      if (boardUnit && boardUnit.items.length > 0) {
        for (const rawItem of boardUnit.items) {
          addItem(rawItem, isPrimaryCarry ? 4 : 2);
        }
      }
    }

    const sortedItems = [...itemCounts.values()]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-Hant"))
      .slice(0, 8);

    return { carryComps: carryList, flexComps: flexList, topItems: sortedItems };
  }, [champion, ranked, itemMap]);

  const filter = readStoredFilter();

  if (state.status === "loading") {
    return (
      <main className="champion-page">
        <p className="empty">正在讀取英雄資料。</p>
      </main>
    );
  }

  if (state.status === "error") {
    return (
      <main className="champion-page">
        <p className="empty">{state.message}</p>
      </main>
    );
  }

  if (!champion) {
    return (
      <main className="champion-page">
        <p className="back">
          <a href={formatHash({ name: "home", filter })}>返回分層</a>
          <a className="theme-toggle" href={formatHash({ name: "data", section: "champions" })}>
            全部英雄圖鑑
          </a>
        </p>
        <h1>找不到這位英雄</h1>
        <p className="empty">
          找不到代號或名稱為「{championId}」的 Set 19 英雄。
          <a href={formatHash({ name: "data", section: "champions" })}> 查看全部英雄圖鑑</a>
        </p>
      </main>
    );
  }

  return (
    <main className="champion-page">
      <p className="back">
        <a href={formatHash({ name: "home", filter })}>返回分層</a>
        <a className="theme-toggle" href={formatHash({ name: "data", section: "champions" })}>
          全部英雄圖鑑
        </a>
        <a className="theme-toggle" href={formatHash({ name: "home", filter, q: champion.name })}>
          首頁篩選此英雄
        </a>
      </p>

      <header className="champ-hero">
        <div className="champ-hero-avatar" data-cost={champion.cost}>
          <Portrait icon={champion.icon} name={champion.name} />
        </div>
        <div className="champ-hero-copy">
          <p className="kicker">Set 19 英雄資料</p>
          <h1>
            {champion.name}
            <span className="cost champ-cost-pill" data-cost={champion.cost}>
              {champion.cost} 費
            </span>
          </h1>
          <div className="champ-trait-pills">
            {champion.traits.map((traitName) => {
              const icon = traitIcons.get(traitName);
              return (
                <a
                  key={traitName}
                  className="champ-trait-pill"
                  href={formatHash({ name: "data", section: "traits", q: traitName })}
                >
                  {icon && (
                    <img
                      src={`${import.meta.env.BASE_URL}icons/set19/${icon}`}
                      alt=""
                      aria-hidden="true"
                    />
                  )}
                  <span>{traitName}</span>
                </a>
              );
            })}
          </div>
          {unlockInfo && (
            <p className="note champ-unlock-box">
              <span className="unlock-badge">
                解鎖條件{unlockInfo.level ? ` · ${unlockInfo.level} 級` : ""}
              </span>{" "}
              <UnlockText text={unlockInfo.condition} champions={state.data.champions} />
            </p>
          )}
        </div>
      </header>

      {patchNotes.length > 0 && (
        <section className="champ-section">
          <h2>{FORECAST_PATCH} 版本改動</h2>
          <ul className="champ-patch-list">
            {patchNotes.map((note) => (
              <li key={note.id}>
                <span className={`forecast-pill is-${note.direction === "buff" ? "up" : "down"}`}>
                  {note.direction === "buff" ? "加強" : "削弱"}
                </span>
                <span>{note.summary}</span>
              </li>
            ))}
          </ul>
          <p className="champ-section-foot">
            <a href="#/forecast">查看全部版本改動與預測 →</a>
          </p>
        </section>
      )}

      {topItems.length > 0 && (
        <section className="champ-section">
          <h2>常見推薦裝備</h2>
          <p className="section-note">整理自目前排行陣容的棋盤配裝與實測主C出裝。</p>
          <ul className="champ-item-list">
            {topItems.map((item) => (
              <li key={item.name}>
                <a
                  className="champ-item-chip"
                  href={formatHash({ name: "data", section: "items", q: item.name })}
                >
                  {item.icon && (
                    <img
                      src={`${import.meta.env.BASE_URL}icons/set19/${item.icon}`}
                      alt={item.name}
                    />
                  )}
                  <span>{item.name}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {collabMatches.length > 0 && (
        <section className="champ-section">
          <h2>所屬合作組合（{collabMatches.length} 組）</h2>
          <ul className="champ-collab-list">
            {collabMatches.map((group) => (
              <li key={group.id}>
                <a
                  className="champ-collab-card"
                  href={formatHash({ name: "data", section: "collab", collab: [champion.name] })}
                >
                  <span className="champ-collab-id">#{group.id}</span>
                  <span>{group.champions.join(" · ")}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="champ-section">
        <h2>以此英雄為主C的陣容（{carryComps.length}）</h2>
        {carryComps.length === 0 ? (
          <p className="empty">目前排行門檻下尚未有以 {champion.name} 為主C的陣容。</p>
        ) : (
          <div className="cards">
            {carryComps.map((view) => (
              <CompCard
                key={view.comp.id}
                view={view}
                href={formatHash({ name: "comp", id: view.comp.id, filter })}
              />
            ))}
          </div>
        )}
      </section>

      <section className="champ-section">
        <h2>棋盤包含此英雄的陣容（{flexComps.length}）</h2>
        {flexComps.length === 0 ? (
          <p className="empty">目前沒有其他排行陣容將 {champion.name} 列在最終棋盤上。</p>
        ) : (
          <div className="cards">
            {flexComps.map((view) => (
              <CompCard
                key={view.comp.id}
                view={view}
                href={formatHash({ name: "comp", id: view.comp.id, filter })}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
