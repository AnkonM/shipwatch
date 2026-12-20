import { Link } from "react-router";
import type { Suspect } from "../api/types.js";
import { Icon } from "./Icon.js";
import { kindPresentation, relativeTime, shortSha } from "../lib/format.js";

export function SuspectList({ suspects, now }: { suspects: Suspect[]; now: Date }) {
  return (
    <ol className="sw-glass suspects sw-suspects">
      {suspects.map((s) => {
        const { label, icon } = kindPresentation(s.kind);
        return (
          <li key={`${s.rank}-${s.service}-${s.sha}`} className="sw-suspect">
            <p className="sw-suspect__head">
              <strong className="sw-suspect__rank">{s.rank}</strong>{" "}
              <span className="sw-subtle">score {s.score.toFixed(2)}</span>{" "}
              <Link className="sw-link" to={`/services/${encodeURIComponent(s.service)}`}>
                {s.service}
              </Link>{" "}
              <span
                className={`timeline-kind sw-badge sw-badge--${s.kind === "rollback" ? "warn" : "neutral"}`}
              >
                <Icon name={icon} small />
                <span>{label}</span>
              </span>{" "}
              <code className="sw-sha">{s.shortSha}</code>
              {s.version && <span> {s.version}</span>}
            </p>
            <p className="sw-small sw-subtle">
              <time dateTime={s.deployedAt}>deployed {relativeTime(now, s.deployedAt)}</time>
              {s.deployedBy && <> by {s.deployedBy}</>},{" "}
              <span>{s.minutesBefore} minutes before</span>
              {" · "}
              {s.previousSha ? (
                <span>
                  {shortSha(s.previousSha)} to {s.shortSha}
                </span>
              ) : (
                <span>First deploy</span>
              )}
              {s.commitCount !== null && (
                <>
                  {" · "}
                  <span>
                    {s.commitCount} {s.commitCount === 1 ? "commit" : "commits"}
                  </span>
                </>
              )}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
