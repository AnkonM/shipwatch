export type AgeLevel = "ok" | "warn" | "stale";

const DAY_MS = 86_400_000;

/**
 * The level uses the exact fractional age while `days` is floored to one decimal, so the number
 * shown to a user can never sit on the far side of a boundary the level did not cross.
 */
export function assessAge(
  deployedAt: Date,
  now: Date,
  cfg: { warnDays: number; staleDays: number },
): { days: number; level: AgeLevel } {
  const exactDays = (now.getTime() - deployedAt.getTime()) / DAY_MS;
  // A deploy "from the future" is clock skew between CI and us, not a real age.
  if (exactDays <= 0) return { days: 0, level: "ok" };
  const days = Math.floor(exactDays * 10) / 10;
  if (exactDays >= cfg.staleDays) return { days, level: "stale" };
  if (exactDays >= cfg.warnDays) return { days, level: "warn" };
  return { days, level: "ok" };
}

export function levelForAhead(aheadBy: number, cfg: { warn: number; stale: number }): AgeLevel {
  if (aheadBy >= cfg.stale) return "stale";
  if (aheadBy >= cfg.warn) return "warn";
  return "ok";
}
