import { useEffect, useMemo, useState } from "react";
import {
  FORECAST_CALL_LABEL,
  FORECAST_PATCH,
  OBSERVED_PATCH,
  PATCH_19_1C,
  forecastComps,
  type ForecastCall,
} from "../domain/forecast";
import { itemLabelMap, type ItemLabel } from "../domain/liveBoard";
import type { ReferenceData } from "../domain/reference";
import type { Dataset } from "../domain/types";
import { formatHash } from "../state";

const ORDER: ForecastCall[] = ["up", "down", "unchanged"];

export function ForecastPage({ dataset }: { dataset: Dataset }) {
  const [call, setCall] = useState<ForecastCall | "all">("all");
  const [itemMap, setItemMap] = useState<Map<string, ItemLabel>>(new Map());

  useEffect(() => {
    let alive = true;
    void fetch(`${import.meta.env.BASE_URL}data/reference.json`)
      .then((res) => (res.ok ? (res.json() as Promise<ReferenceData>) : null))
      .then((ref) => {
        if (alive && ref) setItemMap(itemLabelMap(ref.items));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const forecasts = useMemo(() => forecastComps(dataset.comps, PATCH_19_1C, itemMap), [dataset, itemMap]);
  const byId = useMemo(() => new Map(dataset.comps.map((comp) => [comp.id, comp])), [dataset]);
  const visible = forecasts.filter((item) => call === "all" || item.call === call);
  const unassigned = PATCH_19_1C.filter((note) => note.unassigned);

  return (
    <main className="forecast">
      <p className="back">
        <a href={formatHash({ name: "home", filter: "all" })}>返回分層</a>
      </p>
      <header className="home-hero">
        <h1>19.1c 版本預測</h1>
        <p className="forecast-banner">
          這是預測，不是對局統計。現有陣容數字仍是 {OBSERVED_PATCH}
          （{dataset.meta.patch.label}）的實測。下面的看升、看跌、持平只對照 {FORECAST_PATCH}{" "}
          平衡公告，以及這套陣容裡已經有的英雄、羈絆、裝備和符文。這裡不估算勝率，也不把猜測寫成 Riot 數據。
        </p>
      </header>
      <section className="forecast-notes" aria-label="沒有套進陣容的公告">
        <h2>這幾條沒有套進陣容</h2>
        <ul>
          {unassigned.map((note) => (
            <li key={note.id}>{note.summary}</li>
          ))}
        </ul>
      </section>
      <div className="filters" role="radiogroup" aria-label="預測方向">
        <button type="button" role="radio" aria-checked={call === "all"} className={call === "all" ? "is-on" : ""} onClick={() => setCall("all")}>
          <span>全部</span>
          <small>{forecasts.length}</small>
        </button>
        {ORDER.map((item) => (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={call === item}
            className={call === item ? "is-on" : ""}
            onClick={() => setCall(item)}
          >
            <span>{FORECAST_CALL_LABEL[item]}</span>
            <small>{forecasts.filter((row) => row.call === item).length}</small>
          </button>
        ))}
      </div>
      <ul className="forecast-list">
        {visible.map((item) => {
          const comp = byId.get(item.compId);
          if (!comp) return null;
          return (
            <li key={item.compId} className={`forecast-card is-${item.call}`}>
              <h2>
                <a href={formatHash({ name: "comp", id: comp.id, filter: "all" })}>{comp.name}</a>
                <span className={`forecast-pill is-${item.call}`}>{FORECAST_CALL_LABEL[item.call]}</span>
              </h2>
              <ul>
                {item.reasons.map((reason) => (
                  <li key={reason.noteId}>
                    {reason.direction === "buff" ? "加強" : reason.direction === "nerf" ? "削弱" : "持平"}
                    {" · "}
                    {reason.because}
                    {"。"}
                    {reason.summary}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
