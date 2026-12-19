import { createHash } from "node:crypto";
import type { DeploymentEvent } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { T0, minutesAfterT0, sha } from "../../test/builders.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { FakeDeploymentsRepo } from "../../test/fakes/deploymentsRepo.js";
import { ConflictError, ValidationError } from "../errors.js";
import { createIngestService, deriveIdempotencyKey } from "./ingest.js";

function anEvent(overrides: Partial<DeploymentEvent> = {}): DeploymentEvent {
  return {
    service: "api",
    repo: "acme/shop-api",
    environment: "staging",
    sha: sha("a"),
    status: "success",
    deployedAt: T0.toISOString(),
    ...overrides,
  };
}

function setup() {
  const repo = new FakeDeploymentsRepo();
  const clock = new FixedClock(minutesAfterT0(2));
  return { repo, clock, ingest: createIngestService({ deploymentsRepo: repo, clock }) };
}

describe("IngestService.record", () => {
  it("stores the event with the time it was received", async () => {
    const { ingest, repo } = setup();

    const result = await ingest.record(anEvent({ version: "v1.4.2", deployedBy: "ankon" }));

    expect(result).toEqual({ id: "0", duplicate: false });
    expect(repo.rows[0]).toMatchObject({
      service: "api",
      repo: "acme/shop-api",
      environment: "staging",
      sha: sha("a"),
      version: "v1.4.2",
      status: "success",
      deployedAt: T0,
      receivedAt: minutesAfterT0(2),
      deployedBy: "ankon",
    });
  });

  it("uses the receive time when the event gives no deployedAt", async () => {
    const { ingest, repo } = setup();

    await ingest.record(anEvent({ deployedAt: undefined }));

    expect(repo.rows[0]?.deployedAt).toEqual(minutesAfterT0(2));
  });

  it("stores a failed deployment like any other fact", async () => {
    const { ingest, repo } = setup();

    await ingest.record(anEvent({ status: "failed" }));

    expect(repo.rows[0]?.status).toBe("failed");
  });
});

describe("IngestService.record: the future limit", () => {
  const cases = [
    { name: "an hour in the past", offsetMs: -3_600_000, accepted: true },
    { name: "exactly now", offsetMs: 0, accepted: true },
    { name: "exactly 5 minutes ahead", offsetMs: 300_000, accepted: true },
    { name: "5 minutes and 1 millisecond ahead", offsetMs: 300_001, accepted: false },
    { name: "a day ahead", offsetMs: 86_400_000, accepted: false },
  ];

  it.each(cases)("treats a deployedAt $name correctly", async ({ offsetMs, accepted }) => {
    const { ingest, clock, repo } = setup();
    const deployedAt = new Date(clock.now().getTime() + offsetMs).toISOString();

    const attempt = ingest.record(anEvent({ deployedAt }));

    if (accepted) {
      await expect(attempt).resolves.toMatchObject({ duplicate: false });
    } else {
      await expect(attempt).rejects.toBeInstanceOf(ValidationError);
      expect(repo.rows).toHaveLength(0);
    }
  });

  it("names deployedAt as the bad field", async () => {
    const { ingest } = setup();
    const tooLate = new Date(minutesAfterT0(60)).toISOString();

    const failure = await ingest.record(anEvent({ deployedAt: tooLate })).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(ValidationError);
    expect((failure as ValidationError).details?.map((d) => d.path)).toEqual(["deployedAt"]);
  });
});

describe("IngestService.record: repository pinning", () => {
  it("accepts later events for the repository the service started with", async () => {
    const { ingest, repo } = setup();
    await ingest.record(anEvent({ idempotencyKey: "one" }));

    await ingest.record(anEvent({ idempotencyKey: "two", environment: "prod" }));

    expect(repo.rows).toHaveLength(2);
  });

  it("refuses an event for a different repository, and stores nothing", async () => {
    const { ingest, repo } = setup();
    await ingest.record(anEvent({ idempotencyKey: "one" }));

    const attempt = ingest.record(anEvent({ idempotencyKey: "two", repo: "acme/other" }));

    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
    expect(repo.rows).toHaveLength(1);
  });

  // Known limitation, accepted for v1 (docs/03 and ADR-0002): with no registry there is nothing to
  // lock, so two first events that both look before either writes are both stored. This pins that
  // behaviour; if it ever changes on purpose, change the docs with it.
  it("stores both of two simultaneous first events that name different repositories", async () => {
    const { ingest, repo } = setup();

    const results = await Promise.all([
      ingest.record(anEvent({ idempotencyKey: "one", repo: "acme/first" })),
      ingest.record(anEvent({ idempotencyKey: "two", repo: "acme/second" })),
    ]);

    expect(results.map((r) => r.duplicate)).toEqual([false, false]);
    expect(repo.rows.map((row) => row.repo)).toEqual(["acme/first", "acme/second"]);
  });

  it("is pinned by a failed first event too", async () => {
    const { ingest } = setup();
    await ingest.record(anEvent({ status: "failed", idempotencyKey: "one" }));

    const attempt = ingest.record(anEvent({ idempotencyKey: "two", repo: "acme/other" }));

    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
  });

  it("pins each service separately", async () => {
    const { ingest } = setup();
    await ingest.record(anEvent({ idempotencyKey: "one" }));

    await expect(
      ingest.record(anEvent({ idempotencyKey: "two", service: "web", repo: "acme/web" })),
    ).resolves.toMatchObject({ duplicate: false });
  });

  it("checks the repository before looking for a duplicate", async () => {
    // docs/02 ingest flow: the pin is checked first, so a retry that names another repo is a 409.
    const { ingest } = setup();
    await ingest.record(anEvent({ idempotencyKey: "same" }));

    const attempt = ingest.record(anEvent({ idempotencyKey: "same", repo: "acme/other" }));

    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("IngestService.record: idempotency", () => {
  it("returns the stored id and writes nothing for a repeated key", async () => {
    const { ingest, repo } = setup();
    const first = await ingest.record(anEvent({ idempotencyKey: "run-1-api-staging" }));

    const again = await ingest.record(anEvent({ idempotencyKey: "run-1-api-staging" }));

    expect(again).toEqual({ id: first.id, duplicate: true });
    expect(repo.rows).toHaveLength(1);
  });

  it("treats a reused key with a different payload as a duplicate, not a new event", async () => {
    const { ingest, repo } = setup();
    await ingest.record(anEvent({ idempotencyKey: "k", sha: sha("a") }));

    const again = await ingest.record(anEvent({ idempotencyKey: "k", sha: sha("b") }));

    expect(again.duplicate).toBe(true);
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]?.sha).toBe(sha("a"));
  });

  it("derives the same key for a retry of the same event", async () => {
    const { ingest, repo } = setup();

    const first = await ingest.record(anEvent());
    const retry = await ingest.record(anEvent());

    expect(retry).toEqual({ id: first.id, duplicate: true });
    expect(repo.rows).toHaveLength(1);
  });

  it("stores a different deployment of the same sha at another time", async () => {
    const { ingest, repo } = setup();
    await ingest.record(anEvent({ deployedAt: T0.toISOString() }));

    await ingest.record(anEvent({ deployedAt: minutesAfterT0(1).toISOString() }));

    expect(repo.rows).toHaveLength(2);
  });

  it("uses a client key exactly as given", async () => {
    const { ingest, repo } = setup();

    await ingest.record(anEvent({ idempotencyKey: "8123-api-staging" }));

    expect(repo.rows[0]?.idempotencyKey).toBe("8123-api-staging");
  });

  it("derives a different key when the receive time stands in for a missing deployedAt", async () => {
    // Documented limitation (docs/03): without deployedAt a retry is a new event, which is why
    // report-deploy.sh always sends it.
    const { ingest, repo, clock } = setup();
    await ingest.record(anEvent({ deployedAt: undefined }));
    clock.set(minutesAfterT0(3));

    await ingest.record(anEvent({ deployedAt: undefined }));

    expect(repo.rows).toHaveLength(2);
  });
});

describe("IngestService.record: derived idempotency key", () => {
  it("stores a failed and a successful report for the same deployment moment as two facts", async () => {
    const { ingest, repo } = setup();

    const failed = await ingest.record(anEvent({ status: "failed" }));
    const success = await ingest.record(anEvent({ status: "success" }));

    expect([failed.duplicate, success.duplicate]).toEqual([false, false]);
    expect(repo.rows.map((row) => row.status)).toEqual(["failed", "success"]);
  });

  it("still treats a repeat of the same report as a duplicate", async () => {
    const { ingest, repo } = setup();

    await ingest.record(anEvent({ status: "failed" }));
    const again = await ingest.record(anEvent({ status: "failed" }));

    expect(again.duplicate).toBe(true);
    expect(repo.rows).toHaveLength(1);
  });
});

describe("deriveIdempotencyKey", () => {
  const base = {
    service: "api",
    environment: "staging",
    sha: sha("a"),
    status: "success" as const,
    deployedAt: T0,
  };

  it("is the SHA-256 of service, environment, sha, status and the ISO instant", () => {
    const expected = createHash("sha256")
      .update(`api|staging|${sha("a")}|success|2026-12-18T09:00:00.000Z`)
      .digest("hex");

    expect(deriveIdempotencyKey(base)).toBe(expected);
  });

  it("is the same for the same instant however it was written", () => {
    const forms = ["2026-12-18T09:00:00Z", "2026-12-18T09:00:00.000Z", "2026-12-18T10:00:00+01:00"];

    const keys = forms.map((form) => deriveIdempotencyKey({ ...base, deployedAt: new Date(form) }));

    expect(new Set(keys).size).toBe(1);
  });

  it.each([
    { field: "service", value: "web" },
    { field: "environment", value: "prod" },
    { field: "sha", value: sha("b") },
    { field: "status", value: "failed" },
    { field: "deployedAt", value: minutesAfterT0(1) },
  ])("changes when the $field changes", ({ field, value }) => {
    expect(deriveIdempotencyKey({ ...base, [field]: value })).not.toBe(deriveIdempotencyKey(base));
  });

  it("cannot be confused by moving text between fields", () => {
    const a = deriveIdempotencyKey({ ...base, service: "a", environment: "b-c" });
    const b = deriveIdempotencyKey({ ...base, service: "a-b", environment: "c" });

    expect(a).not.toBe(b);
  });
});
