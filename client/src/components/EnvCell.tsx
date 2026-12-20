import type { Cell } from "../api/types.js";
import { levelPresentation, relativeTime, shortSha } from "../lib/format.js";
import { StatusBadge } from "./StatusBadge.js";

export function EnvCell({ cell, now }: { cell: Cell; now: Date }) {
  const { live, age, lastAttempt } = cell;
  return (
    <div className={live ? "sw-env" : "sw-env sw-env--empty"}>
      {live ? (
        <>
          <p className="sw-env__head">
            <code className="sw-sha">{live.shortSha}</code>
            {live.version && <span className="sw-env__version">{live.version}</span>}
          </p>
          <p className="sw-env__meta">
            {relativeTime(now, live.deployedAt)}
            {live.deployedBy && <> by {live.deployedBy}</>}
          </p>
          {/* "none" is the final environment (or nothing live): age means nothing there. */}
          {age.level !== "none" && (
            <div className="sw-env__badges">
              <StatusBadge
                level={age.level}
                text={`Age: ${levelPresentation(age.level).label}`}
                icon={age.level === "ok" ? "check" : "clock"}
              />
            </div>
          )}
        </>
      ) : (
        <div className="sw-env__badges">
          <StatusBadge level="none" text="Not deployed yet" />
        </div>
      )}
      {lastAttempt && (
        <p className="sw-env__note">
          <StatusBadge level="stale" text="Last attempt failed" icon="alert" />
          <span>
            <code className="sw-sha sw-sha--plain">{shortSha(lastAttempt.sha)}</code>{" "}
            {relativeTime(now, lastAttempt.at)}
          </span>
        </p>
      )}
    </div>
  );
}
