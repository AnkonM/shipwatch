import { QueryClient } from "@tanstack/react-query";

// 15 s: long enough that moving between pages doesn't refetch, short enough that the Refresh
// button and a revisit show current data. No polling: this is a page people open on demand.
export const STALE_TIME_MS = 15_000;

export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { staleTime: STALE_TIME_MS } } });
}
