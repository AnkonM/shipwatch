import { useState } from "react";
import { useTimeline } from "../api/queries.js";
import { useNow } from "../lib/clock.js";
import { kindPresentation, relativeTime } from "../lib/format.js";
import { Icon } from "./Icon.js";
import { EmptyState } from "./EmptyState.js";
import { QueryView } from "./QueryView.js";

export function Timeline({ service, environments }: { service: string; environments: string[] }) {
  const [environment, setEnvironment] = useState<string>("");
  const query = useTimeline(service, environment || undefined);
  const now = useNow();

  return (
    <div className="sw-timeline-wrap">
      <div className="sw-timeline-filter">
        <label className="sw-field">
          <span className="sw-label">Environment</span>
          <span className="sw-select">
            <select value={environment} onChange={(e) => setEnvironment(e.target.value)}>
              <option value="">All environments</option>
              {environments.map((env) => (
                <option key={env} value={env}>
                  {env}
                </option>
              ))}
            </select>
            <Icon name="chevron-down" />
          </span>
        </label>
      </div>
      <QueryView query={query} what="the timeline">
        {(data) => {
          const entries = data.pages.flatMap((page) => page.entries);
          if (entries.length === 0) {
            return <EmptyState title="No deploys recorded" />;
          }
          return (
            <>
              <ol className="sw-timeline">
                {entries.map((e) => {
                  const { label, icon } = kindPresentation(e.kind);
                  return (
                    <li key={e.id} className={`sw-tl timeline-${e.kind}`}>
                      <span
                        className={`sw-tl__dot${e.kind === "failed" ? " sw-tl__dot--danger" : ""}`}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="sw-tl__title">
                          <span
                            className={`timeline-kind${e.kind === "failed" ? " sw-badge sw-badge--danger" : " sw-tl__kind"}`}
                          >
                            <Icon name={icon} small />
                            <span>{label}</span>
                          </span>
                          <span>{e.environment}</span>
                        </div>
                        <div className="sw-tl__meta">
                          <code className="sw-sha">{e.shortSha}</code>
                          {e.version && <span>{e.version}</span>}
                          {e.deployedBy && <span>by {e.deployedBy}</span>}
                        </div>
                      </div>
                      <time className="sw-tl__time" dateTime={e.deployedAt}>
                        {relativeTime(now, e.deployedAt)}
                      </time>
                    </li>
                  );
                })}
              </ol>
              {query.hasNextPage && (
                <button
                  type="button"
                  className="sw-btn sw-btn--sm"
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
