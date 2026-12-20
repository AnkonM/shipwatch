import type { ServiceDetail } from "../api/types.js";
import { describeDiff } from "../lib/diff.js";
import { StatusBadge } from "./StatusBadge.js";

// The url comes from GitHub, but a link is only followed if it really points there.
const GITHUB = "https://github.com/";

/** Only these states have a comparison worth putting in the heading. */
const SUMMARY_IN_HEADING = new Set(["in_sync", "ahead", "target_ahead", "diverged"]);

export function PendingChanges({
  repo,
  promotions,
}: {
  repo: string;
  promotions: ServiceDetail["promotions"];
}) {
  return (
    <>
      {promotions.map((p) => {
        const d = describeDiff(p.diff);
        const inHeading = SUMMARY_IN_HEADING.has(p.diff.state);
        const total = p.diff.state === "ahead" ? p.diff.aheadBy : 0;
        return (
          <section key={`${p.from}>${p.to}`} className="sw-glass sw-panel promotion">
            <h3 className="sw-panel__title promotion__title">
              {p.from} to {p.to}
              {inHeading && `: ${d.summary}`} <StatusBadge level={d.level} text={d.badge} />
            </h3>
            {p.diff.state === "in_sync" && (
              <p className="sw-muted">
                Nothing waiting to ship from {p.from} to {p.to}.
              </p>
            )}
            {!inHeading && <p className="sw-muted">{d.summary}</p>}
            {p.commits.length > 0 && (
              <ul className="commit-list sw-commits">
                {p.commits.map((c) => (
                  <li key={c.sha} className="sw-commit">
                    {c.url.startsWith(GITHUB) ? (
                      <a className="sw-link sw-sha" href={c.url}>
                        {c.shortSha}
                      </a>
                    ) : (
                      <code className="sw-sha">{c.shortSha}</code>
                    )}{" "}
                    <span>{c.title}</span> <span className="sw-subtle">{c.author}</span>
                    {c.prNumbers.map((n) => (
                      <span key={n}>
                        {" "}
                        <a className="sw-link" href={`https://github.com/${repo}/pull/${n}`}>
                          PR #{n}
                        </a>
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            )}
            {/* The list is cut at 50 by the server (oldest first), whatever GitHub returned. */}
            {total > p.commits.length && (
              <p className="sw-small sw-subtle">
                Showing the oldest {p.commits.length} of {total} pending commits
              </p>
            )}
          </section>
        );
      })}
    </>
  );
}
