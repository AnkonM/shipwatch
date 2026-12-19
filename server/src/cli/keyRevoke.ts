import { parseArgs } from "node:util";
import { ApiKeyError, revokeApiKeyById, revokeApiKeyByPrefix } from "../services/apiKeys.js";
import { isEntryPoint, runCli, type CliDeps } from "./run.js";

export async function runKeyRevoke(
  args: { prefix?: string | undefined; id?: string | undefined },
  deps: CliDeps,
): Promise<void> {
  if ((args.prefix === undefined) === (args.id === undefined)) {
    throw new ApiKeyError("Give exactly one of --prefix or --id.");
  }
  const revoked =
    args.id !== undefined
      ? await revokeApiKeyById(deps.repo, deps.clock, args.id)
      : await revokeApiKeyByPrefix(deps.repo, deps.clock, args.prefix as string);
  deps.out.write(
    `Revoked API key "${revoked.label}" (prefix ${revoked.prefix}, id ${revoked.id}).\n`,
  );
}

function usage(message: string): void {
  process.stderr.write(
    `${message}\nUsage: npm run key:revoke -- --prefix <first 8 characters>\n` +
      "       npm run key:revoke -- --id <id from key:list>\n",
  );
  process.exitCode = 1;
}

if (isEntryPoint(import.meta.url)) {
  try {
    const { values } = parseArgs({
      options: { prefix: { type: "string" }, id: { type: "string" } },
      strict: true,
    });
    if (values.prefix === undefined && values.id === undefined) usage("Missing --prefix or --id.");
    else await runCli((deps) => runKeyRevoke(values, deps));
  } catch (err) {
    usage(err instanceof Error ? err.message : "Invalid arguments.");
  }
}
