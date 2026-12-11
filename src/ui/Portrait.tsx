import { useEffect, useState } from "react";

export function Portrait({ icon, name }: { icon: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [icon]);
  if (!icon || failed) {
    return <span className="portrait-missing">{name}</span>;
  }
  return (
    <img
      src={`${import.meta.env.BASE_URL}icons/set19/${icon}`}
      alt=""
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}
