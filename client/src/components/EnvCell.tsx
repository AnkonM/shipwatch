import type { Cell } from "../api/types.js";
import { levelPresentation, relativeTime, shortSha } from "../lib/format.js";
import { StatusBadge } from "./StatusBadge.js";

export function EnvCell({ cell, now }: { cell: Cell; now: Date }) {
  const { live, age, lastAttempt } = cell;
  return (
    <div className="env-cell">
      {live ? (
        <>
          <p className="env-version">
            <code>{live.shortSha}</code>
            {live.version && <span> {live.version}</span>}
          </p>
          <p className="muted">
            {relativeTime(now, live.deployedAt)}
            {live.deployedBy && <> by {live.deployedBy}</>}
          </p>
          {/* "none" is the final environment (or nothing live): age means nothing there. */}
          {age.level !== "none" && (
            <StatusBadge level={age.level} text={`Age: ${levelPresentation(age.level).label}`} />
          )}
        </>
      ) : (
        <p className="muted">Not deployed yet</p>
      )}
      {lastAttempt && (
        <p>
          <StatusBadge level="stale" text="Last attempt failed" />{" "}
          <span className="muted">
            <code>{shortSha(lastAttempt.sha)}</code> {relativeTime(now, lastAttempt.at)}
          </span>
        </p>
      )}
    </div>
  );
}
