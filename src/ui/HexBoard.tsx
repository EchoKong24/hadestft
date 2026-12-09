import type { BoardUnit } from "../domain/types";
import { Portrait } from "./Portrait";

const ROWS = 4;
const COLS = 7;

export function HexBoard({
  units,
  carryId,
  itemIcons,
}: {
  units: BoardUnit[];
  carryId: string;
  itemIcons?: ReadonlyMap<string, string>;
}) {
  const placed = units.filter((unit) => unit.row !== null && unit.col !== null);
  return (
    <div className="hex-wrap">
      <p className="hex-facing">敵方在上方</p>
      <div className="hex-board" role="img" aria-label="推薦的 4 列 7 格棋盤，上方朝向敵人">
        {Array.from({ length: ROWS }, (_, row) => (
          <div key={row} className={row % 2 === 1 ? "hex-row is-offset" : "hex-row"}>
            {Array.from({ length: COLS }, (_, col) => {
              const unit = placed.find((candidate) => candidate.row === row && candidate.col === col);
              return (
                <div key={col} className="hex-slot">
                  <div className={unit ? "hex is-filled" : "hex"} data-cost={unit?.cost}>
                    {unit && <Portrait icon={unit.icon} name={unit.name} />}
                  </div>
                  {unit && (
                    <>
                      <span className="star">{unit.stars}★</span>
                      {unit.id === carryId && <span className="hex-carry">主C</span>}
                      <p className="hex-name">{unit.name}</p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {units.some((unit) => unit.items.length > 0) && (
        <ul className="hex-gear">
          {units
            .filter((unit) => unit.items.length > 0)
            .map((unit) => (
              <li key={unit.id}>
                <strong>{unit.name}</strong>
                {unit.items.map((item) => {
                  const icon = itemIcons?.get(item);
                  return (
                    <span key={item} className="hex-gear-item">
                      {icon ? (
                        <img src={`${import.meta.env.BASE_URL}icons/set19/${icon}`} alt="" />
                      ) : null}
                      {item}
                    </span>
                  );
                })}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
