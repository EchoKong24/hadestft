import { useEffect, useState } from "react";
import { ResilientImg } from "./ResilientImg";

export function Portrait({ icon, name }: { icon: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [icon]);
  if (!icon || failed) {
    return <span className="portrait-missing">{name}</span>;
  }
  return (
    <ResilientImg
      src={`${import.meta.env.BASE_URL}icons/set19/${icon}`}
      alt=""
      draggable={false}
      onFinalError={() => setFailed(true)}
    />
  );
}
