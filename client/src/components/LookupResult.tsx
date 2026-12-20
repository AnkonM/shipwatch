import type { Lookup } from "../api/types.js";
import { shortSha } from "../lib/format.js";
import { StatusBadge, type Tone } from "./StatusBadge.js";
import type { IconName } from "./Icon.js";

function answer(contained: boolean | null): {
  level: "ok" | "none";
  text: string;
  tone: Tone;
  icon: IconName;
} {
  if (contained === true) return { level: "ok", text: "Yes", tone: "ok", icon: "check" };
  if (contained === false) return { level: "none", text: "No", tone: "neutral", icon: "circle-x" };
  return { level: "none", text: "Unknown", tone: "unknown", icon: "question" };
}

export function LookupResult({ result }: { result: Lookup }) {
  const { target } = result;
  return (
    <div className="sw-lookup__result" aria-live="polite">
      <p className="sw-lookup__commit">
        {target.title && <span>{target.title}</span>}
        {target.prNumber ? <span className="sw-subtle"> #{target.prNumber}</span> : null}{" "}
        <code className="sw-sha">{target.shortSha}</code>
      </p>
      {result.state === "not_merged" ? (
        <p className="sw-muted">This PR isn't merged yet</p>
      ) : (
        <ul className="sw-result">
          {result.environments.map((e) => {
            const { level, text, tone, icon } = answer(e.contained);
            return (
              <li key={e.environment} className="sw-result__row">
                <strong className="sw-result__env">{e.environment}</strong>
                <StatusBadge level={level} text={text} tone={tone} icon={icon} />
                <span className="sw-result__detail">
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
