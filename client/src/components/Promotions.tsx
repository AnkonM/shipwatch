import type { OverviewService } from "../api/types.js";
import { describeDiff } from "../lib/diff.js";
import { StatusBadge } from "./StatusBadge.js";

export function Promotions({ promotions }: { promotions: OverviewService["promotions"] }) {
  if (promotions.length === 0) return <span className="muted">None</span>;
  return (
    <ul className="plain-list">
      {promotions.map((p) => {
        const d = describeDiff(p.diff);
        return (
          <li key={`${p.from}>${p.to}`}>
            <span>
              {p.from} to {p.to}: {d.summary}
            </span>{" "}
            <StatusBadge level={d.level} text={d.badge} />
            {d.note && <span className="muted"> {d.note}</span>}
          </li>
        );
      })}
    </ul>
  );
}
