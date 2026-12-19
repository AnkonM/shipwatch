import type { Level } from "../api/types.js";
import { levelPresentation } from "../lib/format.js";

/** Icon plus text, always: the colour is decoration, the words carry the meaning. */
export function StatusBadge({ level, text }: { level: Level; text?: string }) {
  const { label, icon } = levelPresentation(level);
  return (
    <span className={`badge badge-${level}`}>
      <span aria-hidden="true">{icon}</span> <span>{text ?? label}</span>
    </span>
  );
}
