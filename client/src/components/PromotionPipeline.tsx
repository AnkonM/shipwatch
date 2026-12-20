import type { ServiceDetail } from "../api/types.js";
import { describeDiff } from "../lib/diff.js";

type Promotion = ServiceDetail["promotions"][number];

/** Over the limit means the diff itself is flagged; "none" (unknown, unavailable) is neither. */
function limitWords(level: Promotion["diff"]["level"]): string {
  if (level === "ok") return "within the limit";
  if (level === "none") return "not known";
  return "over the limit";
}

/** Dashed only when flagged over the limit; an unknown or unavailable diff is not "over". */
function isOver(promotion: Promotion | undefined): boolean {
  return promotion?.diff.level === "warn" || promotion?.diff.level === "stale";
}

/**
 * The route a change takes: one node per environment, a bar between neighbours. Solid green when
 * what waits is within its limit, dashed amber when it is over, so the state shows without text.
 * The words live in the aria-label, because a screen reader gets nothing from a coloured bar.
 */
export function PromotionPipeline({
  environments,
  promotions,
}: {
  environments: string[];
  promotions: ServiceDetail["promotions"];
}) {
  if (environments.length < 2) return null;
  const label = promotions
    .map(
      (p) => `${p.from} to ${p.to}: ${describeDiff(p.diff).summary}, ${limitWords(p.diff.level)}`,
    )
    .join(". ");

  return (
    <div className="sw-glass sw-panel">
      <div className="sw-pipe" role="img" aria-label={`Promotion pipeline. ${label}`}>
        {environments.map((env, i) => {
          const next = environments[i + 1];
          const promotion = next
            ? promotions.find((p) => p.from === env && p.to === next)
            : undefined;
          return (
            <div key={env} className="sw-pipe__part">
              <div className="sw-pipe__node">
                <span className="sw-pipe__dot" />
                {env}
              </div>
              {next && (
                <div className="sw-pipe__seg">
                  <span
                    className={`sw-pipe__bar${isOver(promotion) ? " sw-pipe__bar--warn" : ""}`}
                  />
                  {/* Only a count fits above a bar; longer states are in the label and the panels below. */}
                  {promotion?.diff.state === "ahead" && (
                    <span className="sw-small sw-muted">{promotion.diff.aheadBy} ahead</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
