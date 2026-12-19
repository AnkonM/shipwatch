import type { Clock } from "../../src/services/ports.js";

/** A clock that only moves when a test says so (docs/05: time is injected, never read). */
export class FixedClock implements Clock {
  constructor(private current: Date) {}

  now(): Date {
    return new Date(this.current);
  }

  set(next: Date): void {
    this.current = next;
  }
}
