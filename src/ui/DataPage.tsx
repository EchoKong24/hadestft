import { useEffect, useMemo, useState } from "react";
import { DATA_SECTIONS, type DataSection, type ReferenceData } from "../domain/reference";
import type { ViewComp } from "../domain/view";
import { formatHash } from "../state";
import { CollabQuery } from "./CollabQuery";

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
          {section === "champions" && <Champions data={state.data} matches={matches} />}
          {section === "collab" && (
            <CollabQuery data={state.data} selected={collab} onChange={onCollab} ranked={ranked} />
          )}
          {section === "items" && <Items data={state.data} matches={matches} />}
          {section === "traits" && <Traits data={state.data} matches={matches} />}
          {section === "augments" && <Augments data={state.data} matches={matches} />}
          {section === "augment-rewards" && <RewardSections table={state.data.augmentRewards} />}
          {section === "trait-rewards" && state.data.traitRewards && <RewardSections table={state.data.traitRewards} />}
          {section === "true-damage" && <TrueDamage table={state.data.trueDamageRewards} />}
        </section>
      )}
    </main>
  );
}

function Champions({ data, matches }: { data: ReferenceData; matches: (name: string) => boolean }) {
  const rows = useMemo(() => data.champions.filter((row) => matches(row.name)), [data.champions, matches]);
  const groups = useMemo(() => {
    const byCost = new Map<number, typeof rows>();
    for (const row of rows) {
      const list = byCost.get(row.cost);
      if (list) list.push(row);
      else byCost.set(row.cost, [row]);
    }
    return [...byCost.entries()].sort((a, b) => a[0] - b[0]);
  }, [rows]);
  return (
    <>
      <p className="ref-note">{data.source.champions}</p>
      <p className="ref-count">{rows.length} 名</p>
      {rows.length === 0 ? (
        <p className="empty">沒有符合的名稱。</p>
      ) : (
        groups.map(([cost, units]) => (
          <section key={cost} className="cost-group" aria-labelledby={`cost-${cost}`}>
            <h3 id={`cost-${cost}`} className="cost-heading" data-cost={cost}>
              {cost} 費
              <span>{units.length}</span>
            </h3>
            <ul className="ref-list dense">
              {units.map((row) => (
                <li key={row.id}>
                  <Icon icon={row.icon} name={row.name} />
                  <div>
                    <strong>{row.name}</strong>
                    <a className="quiet-link" href={formatHash({ name: "home", filter: "all", q: row.name })}>
                      含此英雄的陣容
                    </a>
                    <span className="cost" data-cost={row.cost}>
                      {row.cost} 費
                    </span>
                    <span className="ref-fact">{row.traits.length > 0 ? row.traits.join("、") : "羈絆 —"}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}

function Items({ data, matches }: { data: ReferenceData; matches: (name: string) => boolean }) {
  const rows = useMemo(() => data.items.filter((row) => matches(row.name)), [data.items, matches]);
  const categories = useMemo(() => {
    const order: string[] = [];
    const grouped = new Map<string, typeof rows>();
    for (const row of rows) {
      const category = row.category || "裝備";
      const list = grouped.get(category);
      if (list) list.push(row);
      else {
        grouped.set(category, [row]);
        order.push(category);
      }
    }
    return order.map((category) => ({ category, rows: grouped.get(category) ?? [] }));
  }, [rows]);
  return (
    <>
      <p className="ref-note">{data.source.items}</p>
      <p className="ref-count">{rows.length} 件</p>
      {rows.length === 0 ? (
        <p className="empty">沒有符合的名稱。</p>
      ) : (
        categories.map((group) => (
          <section key={group.category} className="cost-group">
            <h3 className="ref-subhead">{group.category}</h3>
            <ul className="ref-list prose">
              {group.rows.map((row) => (
                <li key={row.id}>
                  <Icon icon={row.icon} name={row.name} />
                  <div>
                    <strong>{row.name}</strong>
                    <p className="ref-fact">合成 {recipeLabel(row)}</p>
                    <p className="ref-desc">效果 {row.effect ?? "—"}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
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
  const rows = useMemo(() => data.traits.filter((row) => matches(row.name)), [data.traits, matches]);
  return (
    <>
      <p className="ref-note">{data.source.traits}</p>
      <p className="ref-count">{rows.length} 個</p>
      {rows.length === 0 ? (
        <p className="empty">沒有符合的名稱。</p>
      ) : (
        <div className="trait-stack">
          {rows.map((row) => (
            <article key={row.id} className="trait-card">
              <header>
                <Icon icon={row.icon} name={row.name} hex />
                <h3>{row.name}</h3>
              </header>
              {row.effect && <p className="ref-desc">{row.effect}</p>}
              {row.breakpoints && row.breakpoints.length > 0 ? (
                <table className="reward-table">
                  <thead>
                    <tr>
                      <th scope="col">斷點</th>
                      <th scope="col">效果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {row.breakpoints.map((breakpoint) => (
                      <tr key={breakpoint.level}>
                        <td>{breakpoint.level}</td>
                        <td>{breakpoint.effect}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="ref-fact">斷點 —　效果 —</p>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function Augments({ data, matches }: { data: ReferenceData; matches: (name: string) => boolean }) {
  const rows = useMemo(() => data.augments.filter((row) => matches(row.name)), [data.augments, matches]);
  return (
    <>
      <p className="ref-note">{data.source.augments}</p>
      <p className="ref-count">{rows.length} 個</p>
      {rows.length === 0 ? (
        <p className="empty">沒有符合的名稱。</p>
      ) : (
        <ul className="ref-list prose">
          {rows.map((row) => (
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
