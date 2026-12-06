import { compMatches } from "../domain/search";
import { FILTERS, type FilterId, type Tier } from "../domain/score";
import type { CompView, ViewComp } from "../domain/view";
import { formatHash, type Route } from "../state";
import { CompCard } from "./CompCard";

const TIER_ORDER: Tier[] = ["S", "A", "B", "C"];

const TIER_NOTE: Record<Tier, string> = {
  S: "這批裡明顯領先",
  A: "高於中位",
  B: "接近中間",
  C: "目前偏弱",
};

export function Home({
  view,
  filter,
  query,
  onFilter,
  onQuery,
}: {
  view: CompView;
  filter: FilterId;
  query: string;
  onFilter: (filter: FilterId) => void;
  onQuery: (query: string) => void;
}) {
  const keep = (comp: ViewComp) => compMatches(comp.comp, query);
  const ranked = view.ranked.filter(keep);
  const steal = view.steal.filter(keep);
  return (
    <main className="home">
      <h1 className="sr-only">鑽石以上的陣容強度</h1>

      <div className="filter-bar">
        <div role="radiogroup" aria-label="樣本門檻" className="filters">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={filter === item.id}
              className={filter === item.id ? "is-on" : ""}
              onClick={() => onFilter(item.id)}
            >
              <span>{item.label}</span>
              <small>{item.hint}</small>
            </button>
          ))}
        </div>
        <p className="filter-note">全部會把小樣本略微拉向平均。20–49 場標成樣本不足。目前 {ranked.length} 套。</p>
        <input
          className="ref-search"
          type="search"
          value={query}
          placeholder="搜尋英雄、羈絆或符文"
          aria-label="搜尋陣容"
          onChange={(event) => onQuery(event.target.value)}
        />
        <a className="data-entry" href={formatHash({ name: "data", section: "champions" })}>
          遊戲數據
        </a>
        <a className="data-entry" href={formatHash({ name: "data", section: "collab" })}>
          合作查詢
        </a>
      </div>

      {ranked.length === 0 ? (
        <p className="empty">{query.trim() ? "沒有符合的陣容。" : "這個樣本門檻下沒有陣容。"}</p>
      ) : (
        TIER_ORDER.filter((tier) => view.tiers[tier].some(keep)).map((tier) => (
          <section key={tier} className="tier" aria-labelledby={`tier-${tier}`}>
            <header className="tier-label">
              <h2 id={`tier-${tier}`} data-tier={tier}>
                {tier}
              </h2>
              <p>{TIER_NOTE[tier]}</p>
            </header>
            <div className="tier-row">
              {view.tiers[tier].filter(keep).map((comp) => (
                <CompCard
                  key={comp.comp.id}
                  view={comp}
                  href={formatHash({ name: "comp", id: comp.comp.id, filter })}
                />
              ))}
            </div>
          </section>
        ))
      )}

      <section className="steal" aria-labelledby="steal-title">
        <header>
          <h2 id="steal-title">偷分區</h2>
          <p>
            出場率低於 1%，綜合分或前四率明顯高過這批平均，而且至少 50 場。用來看看有沒有人已經在偷分，不是叫你無腦跟。玩家數是三個伺服器的不重複人數相加。
          </p>
        </header>
        {steal.length === 0 ? (
          <p className="empty">{query.trim() ? "沒有符合的偷分陣容。" : "這個門檻下沒有符合的偷分陣容。"}</p>
        ) : (
          <div className="tier-row">
            {steal.map((comp) => (
              <CompCard
                key={comp.comp.id}
                view={comp}
                steal
                href={formatHash({ name: "comp", id: comp.comp.id, filter })}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export function homeRoute(filter: FilterId): Route {
  return { name: "home", filter };
}
