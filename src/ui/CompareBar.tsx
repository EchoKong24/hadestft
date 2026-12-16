import type { ViewComp } from "../domain/view";
import { Portrait } from "./Portrait";

export function CompareBar({
  comps,
  onRemove,
  onClear,
  onOpen,
  onPreload,
}: {
  comps: ViewComp[];
  onRemove: (id: string) => void;
  onClear: () => void;
  onOpen: () => void;
  onPreload?: () => void;
}) {
  if (comps.length === 0) return null;
  const ready = comps.length === 2;
  return (
    <aside className="compare-tray" aria-label="陣容對比列">
      <div className="compare-tray-items">
        {comps.map((v) => (
          <span key={v.comp.id} className="compare-tray-pill">
            <span className="compare-tray-avatar">
              <Portrait icon={v.comp.carry.icon} name={v.comp.carry.name} />
            </span>
            <strong>{v.comp.name}</strong>
            <button
              type="button"
              className="compare-tray-rm"
              aria-label={`移出對比：${v.comp.name}`}
              onClick={() => onRemove(v.comp.id)}
            >
              ×
            </button>
          </span>
        ))}
        {comps.length === 1 && <span className="compare-tray-hint">再選 1 套陣容即可並排比較</span>}
      </div>
      <div className="compare-tray-actions">
        <button
          type="button"
          className="compare-tray-go"
          disabled={!ready}
          onMouseEnter={onPreload}
          onFocus={onPreload}
          onClick={onOpen}
        >
          開始對比（{comps.length}/2）
        </button>
        <button type="button" className="quick-chip is-clear" onClick={onClear}>
          清空
        </button>
      </div>
    </aside>
  );
}
