import { skipToken, useQuery } from "@tanstack/react-query";
import { useMatch } from "react-router";
import { useNow } from "../lib/clock.js";
import { relativeTime } from "../lib/format.js";

/**
 * "Updated 3 minutes ago" for the page on screen. It only watches the cache (skipToken: this
 * never fetches), so it can sit in the shared top bar without knowing which page owns the query.
 */
export function UpdatedAt() {
  const service = useMatch("/services/:name");
  const onOverview = useMatch({ path: "/", end: true });
  const queryKey = service
    ? ["service", decodeURIComponent(service.params.name ?? "")]
    : ["overview"];
  const { dataUpdatedAt } = useQuery({ queryKey, queryFn: skipToken });
  const now = useNow();

  if ((!service && !onOverview) || dataUpdatedAt === 0) return null;
  return (
    <span className="sw-small sw-subtle sw-updated">
      Updated {relativeTime(now, new Date(dataUpdatedAt))}
    </span>
  );
}
