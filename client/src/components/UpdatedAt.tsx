import { skipToken, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useMatch } from "react-router";
import { useNow } from "../lib/clock.js";
import { relativeTime } from "../lib/format.js";

/**
 * "Updated 3 minutes ago" for the page on screen. It only watches the cache (skipToken: this
 * never fetches), so it can sit in the shared top bar without knowing which page owns the query.
 */
const TICK_MS = 30_000;

export function UpdatedAt() {
  const service = useMatch("/services/:name");
  const onOverview = useMatch({ path: "/", end: true });
  // Router has already decoded the param, the same value ServicePage reads; decoding again would
  // throw on a malformed path like /services/%E0%A4%A.
  const queryKey = service ? ["service", service.params.name ?? ""] : ["overview"];
  const { dataUpdatedAt } = useQuery({ queryKey, queryFn: skipToken });
  const now = useNow();
  // useNow reads the clock only when rendered, and nothing else re-renders an idle page, so
  // without this tick the label would say "just now" for as long as the tab stays open.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => clearInterval(id);
  }, []);

  if ((!service && !onOverview) || dataUpdatedAt === 0) return null;
  return (
    <span className="sw-small sw-subtle sw-updated">
      Updated {relativeTime(now, new Date(dataUpdatedAt))}
    </span>
  );
}
