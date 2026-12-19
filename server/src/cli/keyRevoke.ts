import { parseArgs } from "node:util";
import { revokeApiKeyByPrefix } from "../services/apiKeys.js";
import { isEntryPoint, runCli, type CliDeps } from "./run.js";

export async function runKeyRevoke(args: { prefix: string }, deps: CliDeps): Promise<void> {
  const revoked = await revokeApiKeyByPrefix(deps.repo, deps.clock, args.prefix);
  deps.out.write(`Revoked API key "${revoked.label}" (prefix ${revoked.prefix}).\n`);
}

function usage(message: string): void {
  process.stderr.write(`${message}\nUsage: npm run key:revoke -- --prefix <first 8 characters>\n`);
  process.exitCode = 1;
}

if (isEntryPoint(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { prefix: { type: "string" } }, strict: true });
    if (values.prefix === undefined) usage("Missing --prefix.");
    else await runCli((deps) => runKeyRevoke({ prefix: values.prefix as string }, deps));
  } catch (err) {
    usage(err instanceof Error ? err.message : "Invalid arguments.");
  }
}
