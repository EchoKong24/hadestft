import { useMemo, useState } from "react";
import {
  COLLAB_GROUPS,
  SONA_NAME,
  collabPicks,
  distinguishingChampions,
  matchingGroups,
  recommendTransitions,
} from "../domain/collab";
import { formatBuilderUnits, type BuilderUnit } from "../domain/guide";
import type { ReferenceData } from "../domain/reference";
import { formatHash } from "../state";
import type { ViewComp } from "../domain/view";
import { Portrait } from "./Portrait";

export function CollabQuery({
  data,
  selected,
  onChange,
  ranked,
}: {
  data: ReferenceData | null;
  selected: string[];
  onChange: (names: string[]) => void;
  ranked: ViewComp[] | null;
}) {
  const [copied, setCopied] = useState(false);
  const picks = collabPicks(selected);
  const byName = useMemo(() => {
    const map = new Map<string, { id: string; icon: string; cost: number; traits: string[] }>();
    for (const champion of data?.champions ?? []) {
      map.set(champion.name, { id: champion.id, icon: champion.icon, cost: champion.cost, traits: champion.traits });
    }
    return map;
  }, [data]);
  const roster = useMemo(() => {
    const names = [...new Set(COLLAB_GROUPS.flatMap((group) => group.champions))];
    return names.sort((a, b) => (byName.get(a)?.cost ?? 9) - (byName.get(b)?.cost ?? 9) || a.localeCompare(b, "zh-Hant"));
  }, [byName]);
  const costs = [...new Set(roster.map((name) => byName.get(name)?.cost ?? 0))].sort((a, b) => a - b);
  const remaining = matchingGroups(picks);
  const splits = remaining.length > 1 ? distinguishingChampions(remaining, picks) : [];
  const locked = remaining.length === 1 ? remaining[0] : undefined;
  const recommendations = useMemo(() => {
    if (!locked || !ranked) return [];
    const traits = new Map<string, string[]>();
    for (const [name, row] of byName) traits.set(name, row.traits);
    return recommendTransitions(
      locked.champions,
      traits,
      ranked.map((view) => ({
        id: view.comp.id,
        name: view.comp.name,
        units: view.comp.board.map((unit) => unit.name),
        traits: view.comp.traits.map((trait) => trait.name),
      })),
    );
  }, [locked, ranked, byName]);
  const sona = byName.get(SONA_NAME);

  const toggle = (name: string) => {
    onChange(picks.includes(name) ? picks.filter((item) => item !== name) : [...picks, name]);
  };

  const copyLink = async () => {
    const url = new URL(window.location.href);
    url.hash = formatHash({ name: "data", section: "collab", collab: picks });
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
    } catch {
      setCopied(false);
      window.prompt("複製這個連結", url.toString());
    }
  };

  return (
    <div className="collab">
      <p className="ref-note">
        每局只會抽到 40 組裡的其中一組，機會相同。點你這局商店看過的合作英雄。索娜每局都有合作，不能用來判斷是哪一組。
      </p>
      <p className="collab-sona">
        {sona ? <Portrait icon={sona.icon} name={SONA_NAME} /> : <span className="ref-icon">{SONA_NAME.slice(0, 1)}</span>}
        <span>索娜固定算進合作。</span>
      </p>

      <div className="collab-status">
        <p>
          還有 <strong>{remaining.length}</strong> 組
          {picks.length > 0 ? `，已選 ${picks.join("、")}` : "。還沒選的時候，40 組都還在。"}
        </p>
        <button type="button" className="theme-toggle" onClick={() => void copyLink()}>
          {copied ? "已複製連結" : "複製連結"}
        </button>
      </div>

      {costs.map((cost) => (
        <div key={cost} className="collab-cost">
          <h3>{cost} 費</h3>
          <div className="collab-picks" role="group" aria-label={`${cost} 費`}>
            {roster
              .filter((name) => (byName.get(name)?.cost ?? 0) === cost)
              .map((name) => {
                const on = picks.includes(name);
                const row = byName.get(name);
                return (
                  <button key={name} type="button" className={on ? "is-on" : ""} aria-pressed={on} onClick={() => toggle(name)}>
                    {row ? <Portrait icon={row.icon} name={name} /> : null}
                    <span>{name}</span>
                  </button>
                );
              })}
          </div>
        </div>
      ))}

      {remaining.length === 0 ? (
        <p className="empty">這幾個英雄不在同一組。拿掉其中一個再看。</p>
      ) : (
        remaining.map((group) => (
          <article key={group.id} className="collab-group">
            <div className="collab-group-head">
              <h3>第 {group.id} 組</h3>
              <button
                type="button"
                className="theme-toggle"
                onClick={() => {
                  const members = [SONA_NAME, ...group.champions];
                  const units: BuilderUnit[] = [];
                  members.forEach((name, idx) => {
                    const champ = byName.get(name);
                    if (!champ) return;
                    const row = idx < 4 ? 0 : 3;
                    const col = idx < 4 ? idx + 1 : idx - 3;
                    units.push({ id: champ.id, row, col, stars: 2 });
                  });
                  window.location.hash = formatHash({
                    name: "builder",
                    u: formatBuilderUnits(units),
                    collab: group.champions.slice(0, 2),
                  });
                }}
              >
                載入到模擬器
              </button>
            </div>
            <ul className="collab-line">
              {group.champions.map((name) => {
                const row = byName.get(name);
                return (
                  <li key={name}>
                    {row ? <Portrait icon={row.icon} name={name} /> : <span className="ref-icon">{name.slice(0, 1)}</span>}
                    <span>{name}</span>
                  </li>
                );
              })}
            </ul>
          </article>
        ))
      )}

      {locked && (
        <section className="collab-locked">
          <h3>
            這一組 <span className="tag">推薦</span>
          </h3>
          <p>索娜固定算進合作，上面五或六人是這局多出來的合作英雄。</p>
          {ranked === null ? (
            <p className="empty">陣容資料還在讀，過渡推薦稍後才列得出來。</p>
          ) : recommendations.length === 0 ? (
            <p className="empty">目前的分層裡沒有和這一組重疊的陣容。</p>
          ) : (
            <>
              <p className="ref-note">下面按英雄和原有羈絆的重疊來排，不是對局統計。</p>
              <ul className="collab-recs">
                {recommendations.map((comp) => (
                  <li key={comp.id}>
                    <a href={formatHash({ name: "comp", id: comp.id, filter: "all" })}>{comp.name}</a>
                    <span>
                      {comp.sharedUnits.length > 0 ? `英雄 ${comp.sharedUnits.join("、")}` : "沒有相同英雄"}
                      {comp.sharedTraits.length > 0 ? ` · 羈絆 ${comp.sharedTraits.join("、")}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {splits.length > 0 && (
        <section>
          <h3>還不能判斷是哪一組</h3>
          <p className="ref-note">下面這些英雄只出現在其中一部分。點了會再縮小，不是在猜答案。</p>
          <div className="collab-picks">
            {splits.map((item) => (
              <button key={item.name} type="button" onClick={() => toggle(item.name)}>
                {byName.get(item.name) ? <Portrait icon={byName.get(item.name)!.icon} name={item.name} /> : null}
                <span>
                  {item.name}
                  <small>
                    {item.count}/{remaining.length} 組
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
