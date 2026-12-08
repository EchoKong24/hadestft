import { compMatches } from "../domain/search";
import { formatUpdated } from "../domain/format";
import { FILTERS, type FilterId, type Tier } from "../domain/score";
import type { Dataset } from "../domain/types";
import type { CompView, ViewComp } from "../domain/view";
import { formatHash, type Route } from "../state";
import { CompCard } from "./CompCard";

const TIER_ORDER: Tier[] = ["S", "A", "B", "C"];

const TIER_NOTE: Record<Tier, string> = {
  S: "明顯領先",
  A: "高於中位",
  B: "接近中間",
  C: "目前偏弱",
};

const QUICK_TAGS = ["Ionic Spark", "K/DA", "True Damage", "心鋼之聲", "殺五社", "無盡之刃", "精進之矛"];

export function Home({
  view,
  meta,
  filter,
  query,
  onFilter,
  onQuery,
}: {
  view: CompView;
  meta: Dataset["meta"];
  filter: FilterId;
  query: string;
  onFilter: (filter: FilterId) => void;
  onQuery: (query: string) => void;
}) {
  const keep = (comp: ViewComp) => compMatches(comp.comp, query);
  const ranked = view.ranked.filter(keep);
  const steal = view.steal.filter(keep);
  const activeTokens = query.trim().split(/[\s,、+]+/).filter(Boolean);

  const toggleTag = (tag: string) => {
    const exists = activeTokens.some((t) => t.toLocaleLowerCase("zh-Hant") === tag.toLocaleLowerCase("zh-Hant"));
    const next = exists
      ? activeTokens.filter((t) => t.toLocaleLowerCase("zh-Hant") !== tag.toLocaleLowerCase("zh-Hant"))
      : [...activeTokens, tag];
    onQuery(next.join(" "));
  };

  return (
    <main className="home">
      <section className="home-hero">
        <h1>聯盟戰棋 S19 陣容攻略。</h1>
        <div className="hero-chips">
          <span>TW2 · KR · NA1 鑽石以上</span>
          <a href={formatHash({ name: "data", section: "items" })}>裝備合成速查</a>
          <a href={formatHash({ name: "data", section: "collab" })}>40 套合作查詢</a>
          <a href={formatHash({ name: "builder" })}>互動陣容模擬器</a>
        </div>
        <p className="hero-updated">
          更新時間：
          <time dateTime={meta.generatedAt}>{formatUpdated(meta.generatedAt)}</time>
        </p>
      </section>

      <div className="tier-window">
        <div className="window-bar">
          <div className="window-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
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
          <input
            className="ref-search"
            type="search"
            value={query}
            placeholder="多關鍵字反查（如：吉茵珂絲 精進之矛）"
            aria-label="搜尋陣容"
            onChange={(event) => onQuery(event.target.value)}
          />
        </div>

        <div className="window-quickbar">
          <span className="quick-label">快速反查</span>
          {QUICK_TAGS.map((tag) => {
            const on = activeTokens.some((t) => t.toLocaleLowerCase("zh-Hant") === tag.toLocaleLowerCase("zh-Hant"));
            return (
              <button
                key={tag}
                type="button"
                className={on ? "quick-chip is-on" : "quick-chip"}
                aria-pressed={on}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            );
          })}
          {query.trim() && (
            <button type="button" className="quick-chip is-clear" onClick={() => onQuery("")}>
              清除條件
            </button>
          )}
        </div>

        <p className="window-subbar">
          目前 {ranked.length} 套陣容 · 「全部」會將小樣本略向平均收縮，20–49 場標示樣本不足。
        </p>

        {ranked.length === 0 ? (
          <p className="empty window-empty">
            {query.trim() ? "沒有同時符合這些條件的陣容。" : "這個樣本門檻下沒有陣容。"}
          </p>
        ) : (
          <div className="tier-list">
            {TIER_ORDER.filter((tier) => view.tiers[tier].some(keep)).map((tier) => (
              <section key={tier} className="tier" aria-labelledby={`tier-${tier}`}>
                <header className="tier-label" data-tier={tier}>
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
            ))}
          </div>
        )}
      </div>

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
