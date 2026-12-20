import type { Level } from "../api/types.js";
import { levelPresentation } from "../lib/format.js";
import { Icon, type IconName } from "./Icon.js";

export type Tone = "ok" | "warn" | "danger" | "neutral" | "unknown";

const TONE_BY_LEVEL: Record<Level, Tone> = {
  ok: "ok",
  warn: "warn",
  stale: "danger",
  none: "neutral",
};

/**
 * Icon plus text, always: the colour is decoration, the words carry the meaning. A caller can
 * pick a more specific icon or tone (a clock for age, "unknown" for an unanswered lookup).
 */
export function StatusBadge({
  level,
  text,
  icon,
  tone,
}: {
  level: Level;
  text?: string;
  icon?: IconName;
  tone?: Tone;
}) {
  const presentation = levelPresentation(level);
  return (
    <span className={`sw-badge sw-badge--${tone ?? TONE_BY_LEVEL[level]}`}>
      <Icon name={icon ?? presentation.icon} small />
      <span>{text ?? presentation.label}</span>
    </span>
  );
}
