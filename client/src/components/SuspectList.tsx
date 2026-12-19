import { Link } from "react-router";
import type { Suspect } from "../api/types.js";
import { kindPresentation, relativeTime, shortSha } from "../lib/format.js";

export function SuspectList({ suspects, now }: { suspects: Suspect[]; now: Date }) {
  return (
    <ol className="suspects">
      {suspects.map((s) => {
        const { label, icon } = kindPresentation(s.kind);
        return (
          <li key={`${s.rank}-${s.service}-${s.sha}`}>
            <p>
              <strong>{s.rank}</strong> <span className="muted">score {s.score.toFixed(2)}</span>{" "}
              <Link to={`/services/${encodeURIComponent(s.service)}`}>{s.service}</Link>{" "}
              <span className="timeline-kind">
                <span aria-hidden="true">{icon}</span> <span>{label}</span>
              </span>{" "}
              <code>{s.shortSha}</code>
              {s.version && <span> {s.version}</span>}
            </p>
            <p className="muted">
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
