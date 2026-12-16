import { useEffect, useMemo, useState } from "react";
import { compareViewComps } from "../domain/compare";
import { loadReference, peekReference } from "../domain/dataCache";
import { formatInt, formatPercent, formatPlace, formatScore } from "../domain/format";
import { compTempo } from "../domain/guide";
import { itemLabelMap } from "../domain/liveBoard";
import type { ReferenceData } from "../domain/reference";
import type { FilterId } from "../domain/score";
import type { ViewComp } from "../domain/view";
import { formatHash } from "../state";
import { Portrait } from "./Portrait";
import { ResilientImg } from "./ResilientImg";

export function CompareModal({
  open,
  comps,
  filter,
  onClose,
  onSwap,
}: {
  open: boolean;
  comps: [ViewComp, ViewComp] | null;
  filter: FilterId;
  onClose: () => void;
  onSwap: () => void;
}) {
  const [refData, setRefData] = useState<ReferenceData | null>(() => peekReference());

  useEffect(() => {
    if (!open) return;
    if (!peekReference()) {
      void loadReference()
        .then((data) => setRefData(data))
        .catch(() => {});
    } else {
      setRefData(peekReference());
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const itemMap = useMemo(() => itemLabelMap(refData?.items ?? []), [refData]);
  const summary = useMemo(
    () => (comps ? compareViewComps(comps[0], comps[1], itemMap) : null),
    [comps, itemMap],
  );

  if (!open || !comps || !summary) return null;
  const [a, b] = comps;
  const tempoA = compTempo(a.comp);
  const tempoB = compTempo(b.comp);

  const rows: {
    label: string;
    aText: string;
    bText: string;
    winner: "a" | "b" | "tie";
  }[] = [
    {
      label: "綜合分",
      aText: formatScore(a.score),
      bText: formatScore(b.score),
      winner: a.score > b.score + 0.05 ? "a" : b.score > a.score + 0.05 ? "b" : "tie",
    },
    {
      label: "平均名次",
      aText: formatPlace(a.avgPlacement),
      bText: formatPlace(b.avgPlacement),
      winner: a.avgPlacement < b.avgPlacement - 0.01 ? "a" : b.avgPlacement < a.avgPlacement - 0.01 ? "b" : "tie",
    },
    {
      label: "前四率",
      aText: formatPercent(a.top4Rate),
      bText: formatPercent(b.top4Rate),
      winner: a.top4Rate > b.top4Rate + 0.001 ? "a" : b.top4Rate > a.top4Rate + 0.001 ? "b" : "tie",
    },
    {
      label: "冠軍率",
      aText: formatPercent(a.winRate),
      bText: formatPercent(b.winRate),
      winner: a.winRate > b.winRate + 0.001 ? "a" : b.winRate > a.winRate + 0.001 ? "b" : "tie",
    },
    {
      label: "樣本場數",
      aText: `${formatInt(a.games)} 場`,
      bText: `${formatInt(b.games)} 場`,
      winner: "tie",
    },
    {
      label: "節奏 / 難度",
      aText: `${tempoA.label} · ${tempoA.difficulty}`,
      bText: `${tempoB.label} · ${tempoB.difficulty}`,
      winner: "tie",
    },
  ];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="雙陣容並排對比"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="compare-modal">
        <header className="compare-modal-head">
          <h2>雙陣容並排比較</h2>
          <div className="compare-modal-actions">
            <button type="button" className="theme-toggle" onClick={onSwap}>
              ⇄ 交換左右
            </button>
            <button type="button" className="trait-spotlight-close" aria-label="關閉比較" onClick={onClose}>
              ✕
            </button>
          </div>
        </header>

        <div className="compare-heroes">
          {[a, b].map((v) => (
            <a
              key={v.comp.id}
              className="compare-hero-card"
              href={formatHash({ name: "comp", id: v.comp.id, filter })}
              onClick={onClose}
            >
              <span className="compare-hero-avatar">
                <Portrait icon={v.comp.carry.icon} name={v.comp.carry.name} />
              </span>
              <div>
                <span className={`score-tier-pill is-${v.tier.toLowerCase()}`}>{v.tier} 級</span>
                <h3>{v.comp.name}</h3>
                <small>主 C：{v.comp.carry.name} · 點擊前往攻略 →</small>
              </div>
            </a>
          ))}
        </div>

        <table className="compare-table">
          <thead>
            <tr>
              <th scope="col">指標</th>
              <th scope="col">{a.comp.name}</th>
              <th scope="col">{b.comp.name}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td className={r.winner === "a" ? "is-win" : ""}>{r.aText}</td>
                <td className={r.winner === "b" ? "is-win" : ""}>{r.bText}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <section className="compare-section">
          <div className="compare-section-head">
            <h3>共同英雄與轉陣重疊</h3>
            <span className="compare-overlap-pill">
              共用 {summary.sharedUnits.length} 隻（重疊度 {Math.round(summary.overlapRatio * 100)}%）
            </span>
          </div>
          {summary.sharedUnits.length > 0 ? (
            <div className="compare-unit-row">
              {summary.sharedUnits.map((u) => (
                <a
                  key={u.id}
                  className="compare-unit-chip is-shared"
                  href={formatHash({ name: "champion", id: u.id })}
                  onClick={onClose}
                >
                  <span className="compare-unit-av" data-cost={u.cost}>
                    <Portrait icon={u.icon} name={u.name} />
                  </span>
                  <span>{u.name}</span>
                </a>
              ))}
            </div>
          ) : (
            <p className="ref-note">兩套陣容最終棋盤沒有重疊英雄，互轉成本較高。</p>
          )}
          <div className="compare-diff-cols">
            <div>
              <p className="compare-diff-label">僅 {a.comp.name} 使用（{summary.onlyAUnits.length}）</p>
              <div className="compare-unit-row">
                {summary.onlyAUnits.map((u) => (
                  <a
                    key={u.id}
                    className="compare-unit-chip"
                    href={formatHash({ name: "champion", id: u.id })}
                    onClick={onClose}
                  >
                    <span className="compare-unit-av" data-cost={u.cost}>
                      <Portrait icon={u.icon} name={u.name} />
                    </span>
                    <span>{u.name}</span>
                  </a>
                ))}
              </div>
            </div>
            <div>
              <p className="compare-diff-label">僅 {b.comp.name} 使用（{summary.onlyBUnits.length}）</p>
              <div className="compare-unit-row">
                {summary.onlyBUnits.map((u) => (
                  <a
                    key={u.id}
                    className="compare-unit-chip"
                    href={formatHash({ name: "champion", id: u.id })}
                    onClick={onClose}
                  >
                    <span className="compare-unit-av" data-cost={u.cost}>
                      <Portrait icon={u.icon} name={u.name} />
                    </span>
                    <span>{u.name}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="compare-section">
          <div className="compare-section-head">
            <h3>共同主 C 裝備（轉陣通用裝）</h3>
            <span className="compare-overlap-pill">共用 {summary.sharedItems.length} 件</span>
          </div>
          {summary.sharedItems.length > 0 ? (
            <div className="compare-item-row">
              {summary.sharedItems.map((it) => (
                <span key={it.name} className="compare-item-chip is-shared">
                  {it.icon && <ResilientImg src={`${import.meta.env.BASE_URL}icons/set19/${it.icon}`} alt="" />}
                  <span>{it.name}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="ref-note">兩套主 C 常用裝備差異較大，建議視開局散件決定走向。</p>
          )}
          <div className="compare-diff-cols">
            <div>
              <p className="compare-diff-label">{a.comp.carry.name} 偏向裝備</p>
              <div className="compare-item-row">
                {summary.onlyAItems.map((it) => (
                  <span key={it.name} className="compare-item-chip">
                    {it.icon && <ResilientImg src={`${import.meta.env.BASE_URL}icons/set19/${it.icon}`} alt="" />}
                    <span>{it.name}</span>
                  </span>
                ))}
              </div>
            </div>
            <div>
              <p className="compare-diff-label">{b.comp.carry.name} 偏向裝備</p>
              <div className="compare-item-row">
                {summary.onlyBItems.map((it) => (
                  <span key={it.name} className="compare-item-chip">
                    {it.icon && <ResilientImg src={`${import.meta.env.BASE_URL}icons/set19/${it.icon}`} alt="" />}
                    <span>{it.name}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
