import { z } from "zod";

// The API contract (docs/03). Server validates requests and tests assert responses with these;
// the client parses every response with them, so both sides agree by construction (ADR-0003).

// ---- building blocks ------------------------------------------------------------------------

const ISO_DATE_TIME = z.iso.datetime({ offset: true });

/** Lowercased before checking, so `API` and `api` are the same service. */
export const ServiceNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9._-]{0,62}$/,
    "must be 1-63 of a-z 0-9 . _ - and start with a letter or digit",
  );

export const EnvironmentNameSchema = z
  .string()
  .regex(/^[a-z0-9-]{1,32}$/, "must be 1-32 of a-z 0-9 -");

export const RepoSchema = z
  .string()
  .trim()
  .toLowerCase()
  // `.` and `..` fit the character set but are path segments, and the name goes into GitHub API paths.
  .regex(/^[a-z0-9-]+\/(?!\.{1,2}$)[a-z0-9._-]+$/, "must look like owner/name");

/** Accepts any case and normalises to lowercase (docs/05 ingest matrix). */
export const ShaSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{40}$/, "must be 40 hex characters")
  .transform((sha) => sha.toLowerCase());

export const ShaPrefixSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{7,40}$/, "must be 7-40 hex characters");

export const LevelSchema = z.enum(["ok", "warn", "stale", "none"]);
export const DeploymentStatusSchema = z.enum(["success", "failed"]);
export const TimelineKindSchema = z.enum(["deploy", "redeploy", "rollback", "failed"]);
/** Kinds a live (successful) entry can have. */
export const LiveKindSchema = z.enum(["deploy", "redeploy", "rollback"]);

// ---- domain shapes (Date, not ISO strings) ----------------------------------------------------

export const DeploymentFactSchema = z.object({
  id: z.string(),
  environment: z.string(),
  sha: z.string(),
  version: z.string().optional(),
  status: DeploymentStatusSchema,
  deployedAt: z.date(),
  deployedBy: z.string().optional(),
});

export const TimelineEntrySchema = DeploymentFactSchema.extend({ kind: TimelineKindSchema });

export const PendingCommitSchema = z.object({
  sha: z.string(),
  shortSha: z.string(),
  title: z.string(),
  author: z.string(),
  date: z.string(),
  url: z.string(),
  prNumbers: z.array(z.number().int().positive()),
});

/** Commits waiting between two adjacent environments (docs/03 `diff`). */
export const DiffSummarySchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("in_sync"), level: z.literal("ok") }),
  z.object({
    state: z.literal("ahead"),
    aheadBy: z.number().int().nonnegative(),
    level: z.enum(["ok", "warn", "stale"]),
    truncated: z.boolean(),
  }),
  z.object({
    state: z.literal("target_ahead"),
    targetAheadBy: z.number().int().nonnegative(),
    level: z.literal("warn"),
  }),
  z.object({
    state: z.literal("diverged"),
    aheadBy: z.number().int().nonnegative(),
    targetAheadBy: z.number().int().nonnegative(),
    level: z.literal("warn"),
  }),
  z.object({ state: z.literal("unknown"), level: z.literal("none") }),
  z.object({ state: z.literal("unavailable"), level: z.literal("none") }),
]);

// ---- write endpoint ----------------------------------------------------------------------------

/** POST /deployments body. Strict: unknown fields are rejected (docs/03 security notes). */
export const DeploymentEventSchema = z.strictObject({
  service: ServiceNameSchema,
  repo: RepoSchema,
  environment: EnvironmentNameSchema,
  sha: ShaSchema,
  version: z.string().max(64).optional(),
  status: DeploymentStatusSchema,
  // The "not more than 5 minutes in the future" rule needs the clock, so the server checks it.
  deployedAt: ISO_DATE_TIME.optional(),
  deployedBy: z.string().max(64).optional(),
  idempotencyKey: z.string().min(1).max(128).optional(),
});

export const IngestResponseSchema = z.object({ id: z.string(), duplicate: z.boolean() });

export const ErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "NOT_FOUND",
  "CONFLICT",
  "PAYLOAD_TOO_LARGE",
  "RATE_LIMITED",
  "UPSTREAM_ERROR",
  "INTERNAL",
]);

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

// ---- read endpoints ----------------------------------------------------------------------------

const LiveVersionSchema = z.object({
  sha: z.string(),
  shortSha: z.string(),
  version: z.string().optional(),
  deployedAt: ISO_DATE_TIME,
  deployedBy: z.string().optional(),
  kind: LiveKindSchema,
});

export const CellSchema = z.object({
  environment: z.string(),
  live: LiveVersionSchema.nullable(),
  age: z.object({ days: z.number().nonnegative(), level: LevelSchema }),
  lastAttempt: z
    .object({ status: z.literal("failed"), at: ISO_DATE_TIME, sha: z.string() })
    .nullable(),
});

const PromotionSchema = z.object({ from: z.string(), to: z.string(), diff: DiffSummarySchema });

export const OverviewResponseSchema = z.object({
  generatedAt: ISO_DATE_TIME,
  environments: z.array(z.string()),
  services: z.array(
    z.object({
      name: z.string(),
      repo: z.string(),
      cells: z.array(CellSchema),
      promotions: z.array(PromotionSchema),
    }),
  ),
});

export const ServiceDetailResponseSchema = z.object({
  name: z.string(),
  repo: z.string(),
  cells: z.array(CellSchema),
  promotions: z.array(
    // Empty unless diff.state is "ahead"; then the oldest 50 pending commits.
    PromotionSchema.extend({ commits: z.array(PendingCommitSchema).max(50) }),
  ),
});

export const TimelineQuerySchema = z.strictObject({
  environment: EnvironmentNameSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.string().min(1).optional(),
});

export const TimelineResponseSchema = z.object({
  entries: z.array(
    z.object({
      id: z.string(),
      environment: z.string(),
      sha: z.string(),
      shortSha: z.string(),
      version: z.string().optional(),
      status: DeploymentStatusSchema,
      kind: TimelineKindSchema,
      deployedAt: ISO_DATE_TIME,
      deployedBy: z.string().optional(),
    }),
  ),
  nextBefore: z.string().nullable(),
});

export const LookupQuerySchema = z
  .strictObject({
    service: ServiceNameSchema,
    pr: z.coerce.number().int().min(1).max(999_999_999).optional(),
    sha: ShaPrefixSchema.optional(),
  })
  .refine((q) => (q.pr === undefined) !== (q.sha === undefined), {
    message: "give exactly one of pr or sha",
    path: ["pr"],
  });

export const LookupResponseSchema = z.object({
  service: z.string(),
  target: z.object({
    sha: z.string(),
    shortSha: z.string(),
    prNumber: z.number().int().positive().nullable().optional(),
    title: z.string().optional(),
  }),
  state: z.enum(["ok", "not_merged"]),
  environments: z.array(
    z.object({
      environment: z.string(),
      deployedSha: z.string().nullable(),
      contained: z.boolean().nullable(),
      reason: z.enum(["no_deploy", "unavailable"]).optional(),
    }),
  ),
});

export const ChangesQuerySchema = z.strictObject({
  // "Not in the future" needs the clock, so the server checks it.
  at: ISO_DATE_TIME,
  windowMinutes: z.coerce.number().int().min(1).max(1440).default(120),
  environment: EnvironmentNameSchema.optional(),
  service: ServiceNameSchema.optional(),
});

export const SuspectSchema = z.object({
  rank: z.number().int().positive(),
  score: z.number().nonnegative(),
  service: z.string(),
  environment: z.string(),
  sha: z.string(),
  shortSha: z.string(),
  version: z.string().optional(),
  kind: LiveKindSchema,
  deployedAt: ISO_DATE_TIME,
  deployedBy: z.string().optional(),
  minutesBefore: z.number().int().nonnegative(),
  previousSha: z.string().nullable(),
  commitCount: z.number().int().nonnegative().nullable(),
});

export const ChangesResponseSchema = z.object({
  at: ISO_DATE_TIME,
  windowMinutes: z.number().int(),
  environment: z.string(),
  suspects: z.array(SuspectSchema).max(10),
});

export const HealthResponseSchema = z.object({ status: z.literal("ok") });

export const ReadyResponseSchema = z.union([
  z.object({ status: z.literal("ok") }),
  z.object({ status: z.literal("unavailable"), check: z.literal("mongo") }),
]);
