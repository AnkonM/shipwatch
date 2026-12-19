import type { Clock } from "./services/ports.js";

/** The real clock. Wired in main.ts; everything else receives a Clock and never reads the time. */
export const systemClock: Clock = { now: () => new Date() };
