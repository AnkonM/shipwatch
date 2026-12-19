import { parseArgs } from "node:util";
import { issueApiKey } from "../services/apiKeys.js";
import { isEntryPoint, runCli, type CliDeps } from "./run.js";

/** Creates a key and prints it. The key is not stored anywhere, so this is the only chance. */
export async function runKeyCreate(args: { label: string }, deps: CliDeps): Promise<void> {
  const issued = await issueApiKey(deps.repo, deps.clock, args.label);
  deps.out.write(
    [
      `Created API key "${issued.label}" (prefix ${issued.prefix}).`,
      "",
      `  ${issued.key}`,
      "",
      "This is the only time it is shown; it cannot be recovered. Put it in your CI secrets now.",
      `To revoke it later: npm run key:revoke -- --prefix ${issued.prefix}`,
      "",
    ].join("\n"),
  );
}

function usage(message: string): void {
  process.stderr.write(`${message}\nUsage: npm run key:create -- --label <name>\n`);
  process.exitCode = 1;
}

if (isEntryPoint(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { label: { type: "string" } }, strict: true });
    if (values.label === undefined) usage("Missing --label.");
    else await runCli((deps) => runKeyCreate({ label: values.label as string }, deps));
  } catch (err) {
    usage(err instanceof Error ? err.message : "Invalid arguments.");
  }
}
