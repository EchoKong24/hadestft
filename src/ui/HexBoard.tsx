import type { BoardUnit } from "../domain/types";
import type { UnlockCondition } from "../domain/unlocks";
import { Portrait } from "./Portrait";
import { ResilientImg } from "./ResilientImg";

const ROWS = 4;
const COLS = 7;

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M5 7V5a3 3 0 1 1 6 0v2h1a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 15H4a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 4 7h1Zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v2Z"
      />
    </svg>
  );
}

export function HexBoard({
  units,
  carryId,
  itemIcons,
  unlocks,
  championHref,
}: {
  units: BoardUnit[];
  carryId: string;
  itemIcons?: ReadonlyMap<string, string>;
  unlocks?: ReadonlyMap<string, UnlockCondition>;
  championHref?: (unit: BoardUnit) => string;
}) {
  const placed = units.filter((unit) => unit.row !== null && unit.col !== null);
  return (
    <div className="hex-wrap">
      <p className="hex-facing">敵方在上方</p>
      <div className="hex-board" role="group" aria-label="推薦的 4 列 7 格棋盤，上方朝向敵人">
        {Array.from({ length: ROWS }, (_, row) => (
          <div key={row} className={row % 2 === 1 ? "hex-row is-offset" : "hex-row"}>
            {Array.from({ length: COLS }, (_, col) => {
              const unit = placed.find((candidate) => candidate.row === row && candidate.col === col);
              const unlock = unit ? unlocks?.get(unit.id) : undefined;
              const unitTitle = unit
                ? `${unit.name} ${unit.stars}★${unit.items.length > 0 ? ` · ${unit.items.join("、")}` : ""}（點擊查看角色頁面）`
                : undefined;
              const href = unit && championHref ? championHref(unit) : null;
              return (
                <div key={col} className="hex-slot" title={unitTitle}>
                  {unit && href ? (
                    <a
                      className="hex is-filled is-link"
                      data-cost={unit.cost}
                      href={href}
                      aria-label={`查看 ${unit.name} 角色資料`}
                    >
                      <Portrait icon={unit.icon} name={unit.name} />
                    </a>
                  ) : (
                    <div className={unit ? "hex is-filled" : "hex"} data-cost={unit?.cost}>
                      {unit && <Portrait icon={unit.icon} name={unit.name} />}
                    </div>
                  )}
                  {unit && (
                    <>
                      {unit.id === carryId && <span className="hex-carry">主C</span>}
                      {unlock && (
                        <span
                          className="hex-unlock-lock"
                          tabIndex={0}
                          aria-label={`${unit.name} 解鎖條件：${unlock.level ? `${unlock.level} 級 · ` : ""}${unlock.condition}`}
                        >
                          <LockIcon />
                          <span className="hex-unlock-tip" role="tooltip">
                            <strong>
                              {unit.name}
                              {unlock.level ? ` · ${unlock.level} 級` : " · 特殊解鎖"}
                            </strong>
                            <span>{unlock.condition}</span>
                          </span>
                        </span>
                      )}
                      {unit.items.length > 0 && (
                        <span className="hex-mini-items">
                          {unit.items.slice(0, 3).map((item, idx) => {
                            const icon = itemIcons?.get(item);
                            return icon ? (
                              <ResilientImg
                                key={`${item}-${idx}`}
                                src={`${import.meta.env.BASE_URL}icons/set19/${icon}`}
                                alt={item}
                                title={item}
                                draggable={false}
                              />
                            ) : (
                              <span key={`${item}-${idx}`} className="hex-mini-fallback" title={item}>
                                {item.slice(0, 1)}
                              </span>
                            );
                          })}
                        </span>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
