/**
 * Promotion order for display: configured environments first (in configured order, only those
 * that have deployments), then any others alphabetically, so a new environment still appears.
 */
export function orderEnvironments(
  names: readonly string[],
  configured: readonly string[],
): string[] {
  const present = new Set(names);
  const known = configured.filter((env) => present.has(env));
  const knownSet = new Set(known);
  const unknown = [...present].filter((env) => !knownSet.has(env)).sort();
  return [...new Set([...known, ...unknown])];
}

/** Each environment paired with the next one in promotion order: `[from, to]`. */
export function adjacentPairs(ordered: readonly string[]): [string, string][] {
  return ordered.slice(1).map((to, i) => [ordered[i] as string, to]);
}
