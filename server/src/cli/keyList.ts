import { listApiKeys } from "../services/apiKeys.js";
import { isEntryPoint, runCli, type CliDeps } from "./run.js";

const HEADER = ["ID", "LABEL", "PREFIX", "CREATED", "LAST USED", "STATUS"];

/** Lists keys by id, label and prefix. Keys and hashes are never read into the output. */
export async function runKeyList(deps: CliDeps): Promise<void> {
  const keys = await listApiKeys(deps.repo);
  if (keys.length === 0) {
    deps.out.write("No API keys yet. Create one with: npm run key:create -- --label <name>\n");
    return;
  }
  const rows = [
    HEADER,
    ...keys.map((k) => [
      k.id,
      k.label,
      k.prefix,
      k.createdAt.toISOString(),
      k.lastUsedAt?.toISOString() ?? "never",
      k.status,
    ]),
  ];
  const widths = HEADER.map((_, col) => Math.max(...rows.map((row) => (row[col] ?? "").length)));
  const line = (row: string[]) =>
    row
      .map((cell, col) => cell.padEnd(widths[col] ?? 0))
      .join("  ")
      .trimEnd();
  deps.out.write(`${rows.map(line).join("\n")}\n`);
}

if (isEntryPoint(import.meta.url)) {
  await runCli(runKeyList);
}
