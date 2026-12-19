import {
  ChangesResponseSchema,
  LookupResponseSchema,
  OverviewResponseSchema,
  ServiceDetailResponseSchema,
  TimelineResponseSchema,
} from "@shipwatch/shared";
import { getJson } from "./client.js";

type Params = Record<string, string | number | undefined>;

/** Leaves out unset values so the URL carries only what the user chose. */
function query(params: Params): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const getOverview = (signal?: AbortSignal) =>
  getJson("/overview", OverviewResponseSchema, signal);

export const getServiceDetail = (name: string, signal?: AbortSignal) =>
  getJson(`/services/${encodeURIComponent(name)}`, ServiceDetailResponseSchema, signal);

export const getTimeline = (
  name: string,
  params: { environment?: string; limit?: number; before?: string },
  signal?: AbortSignal,
) =>
  getJson(
    `/services/${encodeURIComponent(name)}/timeline${query(params)}`,
    TimelineResponseSchema,
    signal,
  );

/** Exactly one of `pr` and `sha`, as the API requires. */
export type LookupParams =
  | { service: string; pr: number; sha?: undefined }
  | { service: string; sha: string; pr?: undefined };

export const getLookup = (params: LookupParams, signal?: AbortSignal) =>
  getJson(`/lookup${query(params)}`, LookupResponseSchema, signal);

export const getChanges = (
  params: { at: string; windowMinutes?: number; environment?: string; service?: string },
  signal?: AbortSignal,
) => getJson(`/changes${query(params)}`, ChangesResponseSchema, signal);
