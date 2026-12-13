import { useEffect, useMemo, useRef, useState } from "react";
import {
  FORECAST_CALL_LABEL,
  FORECAST_PATCH,
  NEXT_PATCH,
  NEXT_PATCH_DATE,
  PATCH_19_1C,
  forecastComps,
  type ForecastCall,
} from "../domain/forecast";
import { itemLabelMap, type ItemLabel } from "../domain/liveBoard";
import type { ReferenceData } from "../domain/reference";
import type { Dataset } from "../domain/types";
import { formatHash } from "../state";
import { Portrait } from "./Portrait";
import { Mark } from "./Sigil";

const ORDER: ForecastCall[] = ["up", "down", "unchanged"];

function DirectionGlyph({ call }: { call: ForecastCall }) {
  if (call === "up") {
    return (
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M8 13V3.5M4 7.2 8 3.2l4 4"
        />
      </svg>
    );
  }
  if (call === "down") {
    return (
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M8 3v9.5M4 8.8l4 4 4-4"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        d="M8 3.2 13.2 12.4H2.8L8 3.2Z"
      />
    </svg>
  );
}

export function ForecastPage({ dataset }: { dataset: Dataset }) {
  const [call, setCall] = useState<ForecastCall | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [itemMap, setItemMap] = useState<Map<string, ItemLabel>>(new Map());
  const spotlightRef = useRef<HTMLElement>(null);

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
  const visible = useMemo(
    () => forecasts.filter((item) => call === "all" || item.call === call),
    [forecasts, call],
  );
  const unassigned = PATCH_19_1C.filter((note) => note.unassigned);

  const activeForecast = useMemo(() => {
    if (!selectedId) return null;
    return visible.find((item) => item.compId === selectedId) ?? null;
  }, [visible, selectedId]);

  const activeComp = activeForecast ? byId.get(activeForecast.compId) ?? null : null;

  const handleSelect = (compId: string) => {
    if (selectedId === compId) {
      setSelectedId(null);
      return;
    }
    setSelectedId(compId);
    requestAnimationFrame(() => {
      spotlightRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  return (
    <main className="forecast">
      <p className="back">
        <a href={formatHash({ name: "home", filter: "all" })}>返回分層</a>
      </p>
      <header className="home-hero">
        <h1>{FORECAST_PATCH} 版本改動與預測</h1>
        <p className="forecast-banner">
          目前正式服已更新至 {dataset.meta.patch.label}。點選任一陣容主C圖示即可展開該陣容受 {FORECAST_PATCH}{" "}
          平衡公告影響的細項（不估算勝率，也不把推論寫成 Riot 數據）。下一版 {NEXT_PATCH} 預計於 {NEXT_PATCH_DATE}{" "}
          上線，官方尚未公開平衡改動，公告釋出後會同步切換為 {NEXT_PATCH} 預測。
        </p>
      </header>

      {unassigned.length > 0 && (
        <section className="forecast-notes" aria-label="沒有套進陣容的公告">
          <h2>這幾條沒有套進陣容</h2>
          <ul>
            {unassigned.map((note) => (
              <li key={note.id}>{note.summary}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="forecast-toolbar">
        <div className="filters" role="radiogroup" aria-label="預測方向">
          <button
            type="button"
            role="radio"
            aria-checked={call === "all"}
            className={call === "all" ? "is-on" : ""}
            onClick={() => setCall("all")}
          >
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
              <span className={`forecast-filter-glyph is-${item}`}>
                <DirectionGlyph call={item} />
              </span>
              <span>{FORECAST_CALL_LABEL[item]}</span>
              <small>{forecasts.filter((row) => row.call === item).length}</small>
            </button>
          ))}
        </div>
        <div className="forecast-legend" aria-label="方向圖示說明">
          <span className="forecast-legend-item is-up">
            <DirectionGlyph call="up" /> 上升
          </span>
          <span className="forecast-legend-item is-down">
            <DirectionGlyph call="down" /> 下降
          </span>
          <span className="forecast-legend-item is-unchanged">
            <DirectionGlyph call="unchanged" /> 持平
          </span>
        </div>
      </div>

      {activeForecast && activeComp && (
        <article
          className={`forecast-spotlight is-${activeForecast.call}`}
          ref={spotlightRef}
          aria-label={`${activeComp.name} 版本改動詳情`}
        >
          <header className="forecast-spotlight-head">
            <div className="forecast-spotlight-title">
              <div className="forecast-spotlight-portrait">
                <Portrait icon={activeComp.carry.icon} name={activeComp.carry.name} />
                <Mark
                  icon={activeComp.signature.icon}
                  kind={activeComp.signature.type}
                  label={activeComp.signature.name}
                />
              </div>
              <div>
                <div className="forecast-spotlight-name-row">
                  <h3>{activeComp.name}</h3>
                  <span className={`forecast-dir-pill is-${activeForecast.call}`}>
                    <DirectionGlyph call={activeForecast.call} />
                    <span>{FORECAST_CALL_LABEL[activeForecast.call]}</span>
                  </span>
                </div>
                <p className="ref-fact">
                  主C {activeComp.carry.name} · {activeComp.signature.name}
                </p>
              </div>
            </div>
            <div className="trait-spotlight-actions">
              <a
                className="theme-toggle"
                href={formatHash({ name: "comp", id: activeComp.id, filter: "all" })}
              >
                查看陣容詳情
              </a>
              <a
                className="theme-toggle"
                href={formatHash({ name: "champion", id: activeComp.carry.id })}
              >
                主C角色頁
              </a>
              <button
                type="button"
                className="trait-spotlight-close"
                aria-label="收起版本改動詳情"
                onClick={() => setSelectedId(null)}
              >
                ✕
              </button>
            </div>
          </header>

          <ul className="forecast-spotlight-reasons">
            {activeForecast.reasons.map((reason) => (
              <li key={reason.noteId}>
                <span
                  className={`forecast-pill is-${
                    reason.direction === "buff" ? "up" : reason.direction === "nerf" ? "down" : "unchanged"
                  }`}
                >
                  {reason.direction === "buff" ? "加強" : reason.direction === "nerf" ? "削弱" : "持平"}
                </span>
                <span>
                  <strong>{reason.because}</strong>。{reason.summary}
                </span>
              </li>
            ))}
          </ul>
          <p className="forecast-spotlight-next">
            下版本 {NEXT_PATCH} 預計 {NEXT_PATCH_DATE} 更新，官方尚未公開平衡改動。
          </p>
        </article>
      )}

      <div className="forecast-icon-grid" role="list" aria-label="版本預測陣容圖示列表">
        {visible.map((item) => {
          const comp = byId.get(item.compId);
          if (!comp) return null;
          const selected = activeForecast?.compId === item.compId;
          return (
            <button
              key={item.compId}
              type="button"
              className={
                selected
                  ? `forecast-icon-tile is-${item.call} is-selected`
                  : `forecast-icon-tile is-${item.call}`
              }
              aria-pressed={selected}
              title={`${comp.name} · ${FORECAST_CALL_LABEL[item.call]}`}
              onClick={() => handleSelect(item.compId)}
            >
              <span className="forecast-tile-visual">
                <span className="forecast-tile-portrait">
                  <Portrait icon={comp.carry.icon} name={comp.carry.name} />
                </span>
                <Mark
                  icon={comp.signature.icon}
                  kind={comp.signature.type}
                  label={comp.signature.name}
                />
                <span
                  className={`forecast-dir-badge is-${item.call}`}
                  aria-label={FORECAST_CALL_LABEL[item.call]}
                >
                  <DirectionGlyph call={item.call} />
                </span>
              </span>
              <span className="forecast-tile-carry">{comp.carry.name}</span>
              <span className="forecast-tile-sig">{comp.signature.name}</span>
            </button>
          );
        })}
      </div>
    </main>
  );
}
