import type { Lookup } from "../api/types.js";
import { shortSha } from "../lib/format.js";
import { StatusBadge } from "./StatusBadge.js";

function answer(contained: boolean | null) {
  if (contained === true) return { level: "ok", text: "Yes" } as const;
  if (contained === false) return { level: "warn", text: "No" } as const;
  return { level: "none", text: "Unknown" } as const;
}

export function LookupResult({ result }: { result: Lookup }) {
  const { target } = result;
  return (
    <div className="lookup-result">
      <p>
        {target.title && <strong>{target.title}</strong>}
        {target.prNumber ? <span> #{target.prNumber}</span> : null} <code>{target.shortSha}</code>
      </p>
      {result.state === "not_merged" ? (
        <p>This PR isn't merged yet</p>
      ) : (
        <ul className="plain-list">
          {result.environments.map((e) => {
            const { level, text } = answer(e.contained);
            return (
              <li key={e.environment}>
                <strong>{e.environment}</strong> <StatusBadge level={level} text={text} />{" "}
                <span className="muted">
                  {e.reason === "no_deploy" && "Nothing deployed there yet"}
                  {e.reason === "unavailable" && "Couldn't check right now"}
                  {!e.reason && e.deployedSha && <>live is {shortSha(e.deployedSha)}</>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
