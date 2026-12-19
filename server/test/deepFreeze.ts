/**
 * Recursively freezes a value so a test fails if a domain function mutates its input
 * (docs/04 invariant 4). Date internals cannot be frozen; domain code never calls setters on them.
 */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
  }
  return value;
}
