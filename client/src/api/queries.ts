import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getOverview, getServiceDetail, getTimeline } from "./endpoints.js";

export const useOverview = () =>
  useQuery({ queryKey: ["overview"], queryFn: ({ signal }) => getOverview(signal) });

export const useServiceDetail = (name: string) =>
  useQuery({
    queryKey: ["service", name],
    queryFn: ({ signal }) => getServiceDetail(name, signal),
  });

/** Newest first; each page's `nextBefore` is the cursor for the page after it. */
export const useTimeline = (name: string, environment: string | undefined) =>
  useInfiniteQuery({
    queryKey: ["timeline", name, environment ?? "all"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      getTimeline(name, { environment, ...(pageParam && { before: pageParam }) }, signal),
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
