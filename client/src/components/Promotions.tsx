import type { OverviewService } from "../api/types.js";
import { describeDiff } from "../lib/diff.js";
import { StatusBadge } from "./StatusBadge.js";

export function Promotions({ promotions }: { promotions: OverviewService["promotions"] }) {
  if (promotions.length === 0) return <span className="sw-subtle">None</span>;
  return (
    <ul className="sw-promo plain-list">
      {promotions.map((p) => {
        const d = describeDiff(p.diff);
        return (
          <li key={`${p.from}>${p.to}`} className="sw-promo__item">
            {/* One sentence, as before: the wording and what a screen reader hears stay unchanged. */}
            <span className="sw-promo__count">
              {p.from} to {p.to}: {d.summary}
            </span>
            <StatusBadge level={d.level} text={d.badge} />
            {d.note && <span className="sw-small sw-subtle sw-promo__note"> {d.note}</span>}
          </li>
        );
      })}
    </ul>
  );
}
