import type { PendingCommit } from "@shipwatch/shared";

const CONVENTIONAL_TITLE = /^([A-Za-z]+)(?:\([^)]*\))?!?: (.*)$/;

// Order here is the order groups appear in the output.
const GROUPS = [
  { heading: "Features", type: "feat" },
  { heading: "Fixes", type: "fix" },
  { heading: "Other", type: undefined },
] as const;

function splitTitle(title: string): { type: string | undefined; text: string } {
  const match = CONVENTIONAL_TITLE.exec(title);
  return match
    ? { type: match[1]!.toLowerCase(), text: match[2]! }
    : { type: undefined, text: title };
}

function groupOf(type: string | undefined): string {
  return (
    GROUPS.find((group) => group.type !== undefined && group.type === type)?.heading ?? "Other"
  );
}

function formatLine(commit: PendingCommit, text: string): string {
  // GitHub squash titles already carry "(#n)"; repeating it would be noise.
  const missing = commit.prNumbers.filter((n) => !new RegExp(`#${n}(?!\\d)`).test(text));
  const refs = missing.length > 0 ? ` (${missing.map((n) => `#${n}`).join(", ")})` : "";
  return `- ${text}${refs} — ${commit.author}`;
}

/** Markdown release notes for pending commits, grouped by Conventional Commit type (docs/04 §7). */
export function buildChangelog(commits: readonly PendingCommit[]): string {
  if (commits.length === 0) return "No pending changes.";

  // Array.prototype.sort is stable, so equal dates keep input order.
  const oldestFirst = [...commits].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

  const lines = new Map<string, string[]>();
  for (const commit of oldestFirst) {
    const { type, text } = splitTitle(commit.title);
    const heading = groupOf(type);
    lines.set(heading, [...(lines.get(heading) ?? []), formatLine(commit, text)]);
  }

  return GROUPS.filter(({ heading }) => lines.has(heading))
    .map(({ heading }) => [`## ${heading}`, ...lines.get(heading)!].join("\n"))
    .join("\n\n");
}
