import {
  API_PREFIX,
  ChangesResponseSchema,
  ErrorResponseSchema,
  HealthResponseSchema,
  IngestResponseSchema,
  LookupResponseSchema,
  OverviewResponseSchema,
  ReadyResponseSchema,
  ServiceDetailResponseSchema,
  TimelineResponseSchema,
} from "@shipwatch/shared";
import type { Express } from "express";
import request from "supertest";
import type { z } from "zod";

/**
 * Parses a response body with its shared schema, so a test fails if the server drifts from the
 * contract the client relies on (docs/05 "Contract"), and returns it fully typed.
 */
export function expectContract<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  return schema.parse(body);
}

/** The `error` object of a docs/03 error response. */
export function errorOf(res: { body: unknown }) {
  return expectContract(ErrorResponseSchema, res.body).error;
}

/**
 * The shared schema every successful response of each route must satisfy (docs/03). Keys are
 * `METHOD /path` under the API prefix, with `:name` for a parameter. A new route without an entry
 * here fails the registry test, and a 2xx from it fails any test that uses `contractAgent`.
 */
export const ROUTE_SCHEMAS: Record<string, z.ZodType> = {
  "GET /health": HealthResponseSchema,
  "GET /ready": ReadyResponseSchema,
  "POST /deployments": IngestResponseSchema,
  "GET /overview": OverviewResponseSchema,
  "GET /services/:name": ServiceDetailResponseSchema,
  "GET /services/:name/timeline": TimelineResponseSchema,
  "GET /lookup": LookupResponseSchema,
  "GET /changes": ChangesResponseSchema,
};

interface RouteLayer {
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: RouteLayer[] };
}

/** Every `METHOD /path` the app answers, read from Express itself rather than from a list. */
export function mountedRoutes(app: Express): string[] {
  const root = (app as unknown as { router: { stack: RouteLayer[] } }).router;
  // Every router in this app is mounted at the API prefix (app.ts), so only the route paths matter.
  return root.stack
    .flatMap((layer) => layer.handle?.stack ?? [])
    .flatMap((layer) =>
      layer.route
        ? Object.keys(layer.route.methods).map(
            (m) => `${m.toUpperCase()} ${layer.route?.path ?? ""}`,
          )
        : [],
    );
}

function patternFor(route: string): RegExp {
  const [, path = ""] = route.split(" ");
  const source = path
    .split("/")
    .map((part) => (part.startsWith(":") ? "[^/]+" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("/");
  return new RegExp(`^${source}$`);
}

const PATTERNS = Object.keys(ROUTE_SCHEMAS).map((route) => ({
  route,
  method: route.split(" ")[0] ?? "",
  pattern: patternFor(route),
}));

function checkContract(method: string, url: string, res: { status: number; body: unknown }): void {
  if (res.status < 200 || res.status >= 300) return;
  const path = (url.split("?")[0] ?? "").replace(API_PREFIX, "");
  const match = PATTERNS.find((p) => p.method === method.toUpperCase() && p.pattern.test(path));
  if (!match) {
    throw new Error(
      `Response ${res.status} has no registered contract schema: add one for ` +
        `${method.toUpperCase()} ${path} to ROUTE_SCHEMAS in server/test/contract.ts`,
    );
  }
  expectContract(ROUTE_SCHEMAS[match.route] as z.ZodType, res.body);
}

type Verb = "get" | "post" | "put" | "patch" | "delete";
const VERBS: readonly Verb[] = ["get", "post", "put", "patch", "delete"];

/**
 * supertest, except that every successful response is checked against its route's schema before
 * the test sees it, and a successful response from a route with no schema fails the test. Use it
 * in place of `request(app)` for the real app, so no 2xx body can escape the contract (docs/05).
 * It checks when the request is awaited; a test that sends with `.end(callback)` is not checked.
 */
export function contractAgent(app: Express) {
  const agent = request(app);
  const wrap = (verb: Verb) => (url: string) => {
    const test = agent[verb](url);
    const original = test.then.bind(test) as (
      onFulfilled: (res: request.Response) => unknown,
    ) => Promise<unknown>;
    (test as unknown as { then: unknown }).then = (onFulfilled?: never, onRejected?: never) =>
      original((res) => {
        checkContract(verb, url, res);
        return res;
      }).then(onFulfilled, onRejected);
    return test;
  };
  return Object.fromEntries(VERBS.map((verb) => [verb, wrap(verb)])) as Record<
    Verb,
    (url: string) => ReturnType<typeof agent.get>
  >;
}
