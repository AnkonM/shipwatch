import { useState } from "react";
import { useTimeline } from "../api/queries.js";
import { useNow } from "../lib/clock.js";
import { kindPresentation, relativeTime } from "../lib/format.js";
import { EmptyState } from "./EmptyState.js";
import { QueryView } from "./QueryView.js";

export function Timeline({ service, environments }: { service: string; environments: string[] }) {
  const [environment, setEnvironment] = useState<string>("");
  const query = useTimeline(service, environment || undefined);
  const now = useNow();

  return (
    <div>
      <p>
        <label>
          Environment{" "}
          <select value={environment} onChange={(e) => setEnvironment(e.target.value)}>
            <option value="">All environments</option>
            {environments.map((env) => (
              <option key={env} value={env}>
                {env}
              </option>
            ))}
          </select>
        </label>
      </p>
      <QueryView query={query} what="the timeline">
        {(data) => {
          const entries = data.pages.flatMap((page) => page.entries);
          if (entries.length === 0) {
            return <EmptyState title="No deploys recorded" />;
          }
          return (
            <>
              <ul className="timeline">
                {entries.map((e) => {
                  const { label, icon } = kindPresentation(e.kind);
                  return (
                    <li key={e.id} className={`timeline-${e.kind}`}>
                      <span className="timeline-kind">
                        <span aria-hidden="true">{icon}</span> <span>{label}</span>
                      </span>{" "}
                      <span>{e.environment}</span> <code>{e.shortSha}</code>
                      {e.version && <span> {e.version}</span>}{" "}
                      <span className="muted">
                        <time dateTime={e.deployedAt}>{relativeTime(now, e.deployedAt)}</time>
                        {e.deployedBy && <> by {e.deployedBy}</>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {query.hasNextPage && (
                <button
                  type="button"
                  onClick={() => void query.fetchNextPage()}
                  disabled={query.isFetchingNextPage}
                >
                  Load older entries
                </button>
              )}
            </>
          );
        }}
      </QueryView>
    </div>
  );
}
