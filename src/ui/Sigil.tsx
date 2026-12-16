import { ResilientImg } from "./ResilientImg";

interface MarkProps {
  icon: string;
  kind: "trait" | "augment";
  label: string;
}

export function Mark({ icon, kind, label }: MarkProps) {
  return (
    <span className={`sigil ${kind}`} title={label}>
      <ResilientImg src={`${import.meta.env.BASE_URL}icons/set19/${icon}`} alt="" />
      <span className="sr-only">{kind === "augment" ? "符文" : "羈絆"} {label}</span>
    </span>
  );
}
