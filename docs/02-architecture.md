# 02 — Architecture

## Shape
One repo, three workspaces, one production container. In production the Express server also serves the built React app, so there are exactly two runtime pieces: **app** and **mongo**.

```mermaid
flowchart LR
  CI[CI pipeline<br/>report-deploy.sh] -->|POST /api/v1/deployments<br/>x-api-key| API
  subgraph app[Shipwatch container]
    UI[React SPA<br/>static files] --- API[Express API]
  end
  Browser --> UI
  Browser -->|GET /api/v1/*| API
  API --> DB[(MongoDB)]
  API -->|compare, PR lookup<br/>read-only, cached| GH[GitHub REST API]
```

## Layers (server)
```mermaid
flowchart TB
  http[http: routes + middleware<br/>zod parse, auth, error mapping] --> svc[services: use-cases]
  svc --> dom[domain: pure functions]
  svc --> repo[repositories: Mongoose]
  svc --> gw[gateways: GitHub]
  repo -. implements .-> ri[(interfaces in services/ports.ts)]
  gw -. implements .-> ri
```
Rules: arrows only point downward; `domain` imports nothing outside itself (and `shared` types); services depend on **ports** (interfaces) and receive implementations via `createApp(deps)`. This makes every service testable with in-memory fakes, and integration tests swap only the GitHub gateway.

## Dependency injection
`createApp({ deploymentsRepo, apiKeyRepo, compareCache, github, clock, config, logger, clientDir? })` returns an Express app. When `clientDir` holds an `index.html` (production: `client/dist`, found relative to the server file so it works from source and from the Docker layout), the app also serves the built client after every API route: hashed files under `/assets` are cached for a year, `index.html` is `no-cache`, any other non-`/api` GET without a file extension gets `index.html` (client-side routes), and `/api/*` keeps its JSON 404. In dev the folder is absent and Vite serves the client. `main.ts` wires real implementations; tests wire fakes. `Clock` is `{ now(): Date }` — tests use a fixed clock.

## Ports (`services/ports.ts`)
```ts
interface DeploymentsRepo {
  insert(fact: NewDeployment): Promise<{ id: string; duplicate: boolean }>; // unique idempotencyKey
  repoForService(service: string): Promise<string | null>;
  recentByService(service: string, since: Date): Promise<DeploymentFact[]>; // deployedAt >= since
  latestSuccessByEnvironment(service: string): Promise<DeploymentFact[]>; // one per env, any age
  listServices(): Promise<{ name: string; repo: string }[]>;
  environments(): Promise<string[]>; // every environment name any event used
  recentAll(since: Date, until: Date): Promise<(DeploymentFact & { service: string })[]>; // used by /changes; both ends included
  ping(): Promise<void>;
}
interface ApiKeyRepo { create(key: NewApiKey): Promise<{ id: string }>; findActiveByHash(hash: string): Promise<ApiKeyRecord | null>; findActiveByPrefix(prefix: string): Promise<ApiKeyRecord[]>; touch(id: string, at: Date): Promise<void>; revoke(id: string, at: Date): Promise<void>; } // create/revoke/findActiveByPrefix serve the CLI
interface CompareCache { get(repo: string, base: string, head: string): Promise<CompareResult | null>; put(repo: string, base: string, head: string, r: CompareResult): Promise<void>; }
interface GitHubGateway {
  compare(repo: string, base: string, head: string): Promise<CompareResult>; // full 40-char SHAs only
  getPullRequest(repo: string, n: number): Promise<{ number: number; title: string; state: "open" | "closed"; merged: boolean; mergeCommitSha: string | null; headSha: string }>; // headSha: the only SHA an unmerged PR has
  resolveSha(repo: string, ref: string): Promise<string>; // short (7+) or full → full
  listCommits(repo: string, limit: number): Promise<RawCommit[]>; // newest first, 1–100; only the seed uses it
}
// Typed errors, all extending GitHubError and defined in services/ports.ts next to the port (so
// services never import the adapter): GitHubNotFoundError (404, and 422, which GitHub uses for an unknown commit; any call),
// GitHubRateLimitError (429, or 403 with rate-limit headers), GitHubUnavailableError (5xx after one
// retry, timeout, network failure, any other refusal; a bad token or missing permission lands here
// too, so the gateway logs the HTTP status). They carry no cause, so no token can leak.
// CompareResult: { status: "ahead"|"behind"|"identical"|"diverged"; aheadBy; behindBy; totalCommits; commits: RawCommit[] }
```
Keep interfaces small; add a method only when a use-case needs it. Reads merge `latestSuccessByEnvironment` into the recent window (de-duplicated by `id`) before calling `deriveTimeline`, so an environment whose last deploy is older than the window still shows its live version instead of "never deployed". The window is 90 days, a constant (ADR-0006). Environment columns are the configured `ENV_ORDER` names in order, then any other environment seen in the data, alphabetically, so a configured environment with no deploys yet still shows as a column.

## Key flows
**Ingest**
```mermaid
sequenceDiagram
  participant CI
  participant H as http
  participant S as IngestService
  participant R as DeploymentsRepo
  CI->>H: POST /deployments (key, body)
  H->>H: auth (hash+timingSafeEqual), read body (≤100 kB), zod parse
  H->>S: record(event)
  S->>R: find service pinned repo
  S->>R: insert (unique idempotencyKey)
  R-->>S: created | duplicate
  S-->>H: result
  H-->>CI: 201 created | 200 duplicate | 4xx error
```
The key is checked before the body is read, so a caller without one gets 401 for any body. Every response carries helmet's default headers (CSP limited to this origin; `upgrade-insecure-requests` is off because compose serves plain http on localhost), and `/api` is limited per IP to `RATE_LIMIT_PER_MIN` requests a minute, except `/api/v1/health`, `/api/v1/ready` and `POST /api/v1/deployments` (runners that share an address must never lose a deploy event; ingest is protected by its API key, and only its failed requests count, against a separate budget of the same size; past that budget a request that carries a valid key is still accepted). Trust proxy is off, so behind a proxy all clients share one IP, and the in-memory counter is per instance. A service is pinned to the repository of its first event. With no registry collection, two simultaneous *first* events for a new service that name different repos can both be stored; this is accepted for v1 (ADR-0002, docs/03 "Known race").
**Overview**
```mermaid
sequenceDiagram
  participant UI
  participant S as OverviewService
  participant R as DeploymentsRepo
  participant D as domain
  participant C as CompareCache
  participant G as GitHub
  UI->>S: GET /overview
  S->>R: recent deployments + latest success per env (any age)
  S->>D: deriveTimeline, liveState, age levels
  loop each adjacent env pair (≤4 concurrent)
    S->>C: get(repo, base, head)
    alt miss
      S->>G: compare(base, head)
      G-->>S: result | error
      S->>C: put (success only)
    end
  end
  S->>D: summarizePending, behind levels
  S-->>UI: overview (diff.state per pair)
```

## Folder layout
```
server/src/
  main.ts            wiring only
  app.ts             createApp(deps)
  config.ts          zod-validated env → Config
  domain/            envOrder, timeline, staleness, pending, containment, suspects, changelog, pagination, sha, types
  services/          ingest, overview, serviceDetail, serviceView, lookup, changes, compare, safeCompare, history, deadline, limitedGateway, apiKeys, ports.ts
  repositories/      deployments, apiKeys, compareCache, mongo (connection) (+ in-memory fakes in server/test/fakes/)
  gateways/          github.ts (Octokit adapter; its typed errors live in services/ports.ts)
  http/              routes/*.ts, middleware/{auth,error,requestId,rateLimit}.ts, staticClient.ts
  seed/              plan.ts (pure), run.ts, args.ts: the demo-data story and its runner
  cli/               keyCreate.ts, keyList.ts, keyRevoke.ts, seed.ts
server/test/         integration/, fixtures/github/, builders.ts, fakes/
client/src/
  api/               client.ts (getJson, ApiError, ContractError), endpoints.ts (one function per read endpoint, parsed with shared schemas), queries.ts (TanStack Query hooks), types.ts
  components/        Layout, ErrorBoundary, Loading, EmptyState, ErrorState, QueryView, PageHeading, RefreshButton, UpdatedAt, Icon, EnvGrid, EnvCell, StatusBadge, PromotionPipeline, Promotions, PendingChanges, Timeline, LookupBar, LookupResult, SuspectList
  pages/             OverviewPage, ServicePage, ChangesPage, NotFoundPage
  lib/               pure helpers (format, diff, lookup and changes form validation, error messages, clock), query client
  styles/            global CSS
  test/              jsdom setup, render helper
shared/src/          schemas.ts (zod), domain.ts (types inferred from the schemas), index.ts (API_PREFIX)
```

## Tech choices
| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript strict, ESM | Safer refactors, readable contracts |
| API | Express 5 | Familiar; native async error handling |
| DB | MongoDB + Mongoose | Required stack; schema + index declarations |
| Validation | zod | One schema for runtime and types; shared with client |
| Logging | pino + pino-http | Structured, redaction support |
| Hardening | helmet, express-rate-limit | Standard, small |
| GitHub | @octokit/rest behind a port | Mockable, swappable |
| UI | React + Vite + React Router + TanStack Query | Fast dev, built-in caching/loading states |
| Tests | Vitest everywhere, Supertest, mongodb-memory-server, Testing Library (react, user-event, jest-dom) on jsdom | One runner, fast |
| Mutation | Stryker (domain only, on demand) | Evidence of test strength (docs/07) |

## Configuration (env → `config.ts`, validated at boot; app refuses to start on invalid values)
| Var | Default | Meaning |
|---|---|---|
| `PORT` | 8080 | HTTP port |
| `MONGO_URL` | — (required) | Mongo connection string |
| `GITHUB_TOKEN` | unset | Optional read-only token; raises rate limit |
| `ENV_ORDER` | `dev,staging,prod` | Promotion order; unknown envs sort after, alphabetically |
| `AGE_WARN_DAYS` / `AGE_STALE_DAYS` | 3 / 7 | Age thresholds for non-final envs |
| `BEHIND_WARN` / `BEHIND_STALE` | 10 / 25 | Commits ahead thresholds |
| `RATE_LIMIT_PER_MIN` | 120 | Per IP |
| `CORS_ORIGIN` | unset (same-origin) | Dev only |
| `LOG_LEVEL` | info | pino level |

Validation rules: `MONGO_URL` must start with `mongodb://` or `mongodb+srv://`; an empty value counts as unset (so `.env.example`'s `GITHUB_TOKEN=` means "no token"); numbers are positive integers (`PORT` 1–65535); `ENV_ORDER` entries follow the environment-name rule and may not repeat; `AGE_WARN_DAYS < AGE_STALE_DAYS` and `BEHIND_WARN < BEHIND_STALE`. On failure the process prints each invalid variable (never its value) and exits with code 1. `npm run dev` loads `.env` from the repo root if it exists.

## Resilience principles
1. Ingest depends only on Mongo.
2. Compare results are cached by `(repo, baseSha, headSha)` forever (commits are immutable); errors are never cached. Simultaneous requests for one pair share a single GitHub call, and a cache that cannot be read or written never fails a request.
3. GitHub calls (compare, pull request and SHA lookups together): ≤4 concurrent; 5 s timeout for each attempt; a 5xx or network failure gets one retry, a timeout gets none. The gateway and the compare service only raise typed errors. The read services turn them into `diff.state = "unavailable"` (overview, detail), `commitCount: null` (changes) or `contained: null` (lookup); lookup by PR is the one place that answers 502. A compare GitHub cannot find (for example a force-pushed SHA) is treated the same way. Not-found results are not cached, so such a pair asks GitHub again on every render (known limitation).
4. Every read path returns partial data over failing entirely when **GitHub** fails. A MongoDB failure is different: there is nothing to show, so the read answers 500 `INTERNAL` in the standard shape. The overview and the service page each have one overall time budget of 8 seconds (`READ_BUDGET_MS`); a pair whose compare has not finished by then is shown as `unavailable` and the rest of the response is returned.
5. Request IDs in logs and `x-request-id` response header.

## Observability
Structured JSON logs (pino); every request line carries a flat `reqId`, also returned as `x-request-id` (a caller's id is accepted only if it is 1–128 characters of `A-Za-z0-9._-`, otherwise a UUID is generated). `x-api-key`, `authorization` and cookie headers are redacted. At boot the server starts listening even if Mongo is down and retries the connection every 5 s, building indexes once connected; meanwhile `/api/v1/health` (process up) stays 200 and `/api/v1/ready` (Mongo ping) answers 503. A write during an outage fails at once instead of waiting (no command buffering). No metrics endpoint in v1 (listed as next step).
