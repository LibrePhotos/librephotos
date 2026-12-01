/**
 * @jest-environment node
 *
 * The worker loop: claim → run → record → chain → yield. What is tested here is
 * the *driver*, with trivial handlers — the real handlers get their cover in
 * ./chaining.test.ts and ../../__tests__/pipeline.test.ts.
 */
import { sql } from "drizzle-orm";
import { createDatabase, type SqlExecutor } from "@librephotos/local-db";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { claimNextJob, enqueueJob, enqueueJobs, getJob } from "../queue";
import { runWorker, resetBootReclaimForTests, type JobHandlers } from "../worker";
import { MAX_JOB_ATTEMPTS, jobPayload } from "../types";
import { defined } from "@/test/defined";

/** Synchronous yield: keeps the tests fast and deterministic. */
const fastYield = () => Promise.resolve();

async function stateOf(t: TestDb, id: number): Promise<string> {
  return (await t.db.get<{ state: string }>(sql`SELECT state FROM job_queue WHERE id = ${id}`)).state;
}

describe("job worker", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    resetBootReclaimForTests();
  });
  afterEach(() => t.close());

  it("drains the queue and records every job as done", async () => {
    const ran: string[] = [];
    await enqueueJobs(t.db, [
      { kind: "outbox_replay" },
      { kind: "hash_batch" },
      { kind: "thumb_prefetch" },
    ]);
    const handlers: JobHandlers = {
      outbox_replay: async () => void ran.push("outbox_replay"),
      hash_batch: async () => void ran.push("hash_batch"),
      thumb_prefetch: async () => void ran.push("thumb_prefetch"),
    };

    const stats = await runWorker(t.db, { handlers, yield: fastYield });

    expect(ran).toEqual(["outbox_replay", "hash_batch", "thumb_prefetch"]);
    expect(stats.processed).toBe(3);
    expect(stats.succeeded).toBe(3);
    expect(stats.stoppedReason).toBe("drained");
    expect(
      (await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM job_queue WHERE state = 'done'`)).c
    ).toBe(3);
  });

  it("reclaims a running row left by a killed process before it starts", async () => {
    await enqueueJob(t.db, { kind: "hash_batch" });
    await claimNextJob(t.db, 1_000);

    let ran = 0;
    await runWorker(t.db, { handlers: { hash_batch: async () => void (ran += 1) }, yield: fastYield });

    // Without the boot reclaim this job is unreachable forever — the durable
    // equivalent of the reload that discarded the old pipeline's call stack.
    expect(ran).toBe(1);
  });

  it("runs the boot reclaim only once per process", async () => {
    const noop: JobHandlers = { hash_batch: async () => {} };
    await enqueueJob(t.db, { kind: "hash_batch" });
    await runWorker(t.db, { handlers: noop, yield: fastYield });

    // A second drain must NOT steal a job another drain legitimately owns.
    const id = defined(await enqueueJob(t.db, { kind: "hash_batch" }));
    await claimNextJob(t.db, 2_000);
    await runWorker(t.db, { handlers: noop, yield: fastYield });
    expect(await stateOf(t, id)).toBe("running");
  });

  it("chains follow-up jobs enqueued by a handler", async () => {
    await enqueueJob(t.db, { kind: "device_scan", payload: { chunk: 0 } });
    const chunks: number[] = [];
    const handlers: JobHandlers = {
      device_scan: async ({ job }) => {
        const payload: unknown = JSON.parse(job.payload ?? "{}");
        const chunk =
          typeof payload === "object" && payload !== null && "chunk" in payload && typeof payload.chunk === "number"
            ? payload.chunk
            : NaN;
        chunks.push(chunk);
        // A self-continuation: only legal because the worker records this job's
        // outcome before applying `enqueue`, freeing the dedupe key.
        return chunk < 3
          ? { enqueue: [{ kind: "device_scan", payload: { chunk: chunk + 1 } }] }
          : {};
      },
    };

    await runWorker(t.db, { handlers, yield: fastYield });
    expect(chunks).toEqual([0, 1, 2, 3]);
  });

  it("records a job as done and enqueues its chained jobs in one step, so a kill cannot lose the chain", async () => {
    await enqueueJob(t.db, { kind: "remote_delta", payload: { entity: "photo", page: 0 } });
    let killed = false;
    const dying: SqlExecutor = {
      exec: (text, params, method) => {
        if (killed || /^\s*INSERT INTO job_queue/i.test(text)) {
          killed = true;
          return Promise.reject(new Error("process killed"));
        }
        return t.executor.exec(text, params, method);
      },
      batch: (statements) => {
        if (killed || statements.some((s) => /^\s*INSERT INTO job_queue/i.test(s.sql))) {
          killed = true;
          return Promise.reject(new Error("process killed"));
        }
        return t.executor.batch(statements);
      },
    };
    const chain: JobHandlers = {
      remote_delta: async (ctx) => {
        const page = jobPayload("remote_delta", ctx.job).page ?? 0;
        return page === 0 ? { enqueue: [{ kind: "remote_delta", payload: { entity: "photo", page: 1 } }] } : undefined;
      },
    };
    await runWorker(createDatabase(dying), { handlers: chain, yield: fastYield }).catch(() => undefined);
    expect(killed).toBe(true);

    resetBootReclaimForTests();
    const pages: number[] = [];
    await runWorker(t.db, {
      handlers: {
        remote_delta: async (ctx) => {
          const page = jobPayload("remote_delta", ctx.job).page ?? 0;
          pages.push(page);
          return page === 0 ? { enqueue: [{ kind: "remote_delta", payload: { entity: "photo", page: 1 } }] } : undefined;
        },
      },
      yield: fastYield,
    });
    expect(pages).toEqual([0, 1]);
  });

  it("aggregates applied/deleted counts across jobs", async () => {
    await enqueueJobs(t.db, [
      { kind: "remote_delta", payload: { entity: "photo" } },
      { kind: "remote_delta", payload: { entity: "person" } },
    ]);
    const stats = await runWorker(t.db, {
      handlers: { remote_delta: async () => ({ applied: 5, deleted: 2 }) },
      yield: fastYield,
    });
    expect(stats.applied).toBe(10);
    expect(stats.deleted).toBe(4);
    expect(stats.byKind.remote_delta).toBe(2);
  });

  it("retries a throwing job behind a backoff window, then parks it as failed", async () => {
    const id = defined(await enqueueJob(t.db, { kind: "hash_batch" }));
    let calls = 0;
    const handlers: JobHandlers = {
      hash_batch: async () => {
        calls += 1;
        throw new Error("disk on fire");
      },
    };

    // First drain: one attempt, then the backoff window closes the queue.
    let now = 1_000;
    await runWorker(t.db, { handlers, yield: fastYield, now: () => now });
    expect(calls).toBe(1);
    expect(defined(await getJob(t.db, id)).state).toBe("pending");
    expect(defined(await getJob(t.db, id)).last_error).toBe("disk on fire");

    // Walk the clock past each window until the attempt cap is spent.
    for (let i = 1; i < MAX_JOB_ATTEMPTS; i += 1) {
      now += 10 * 60_000;
      await runWorker(t.db, { handlers, yield: fastYield, now: () => now });
    }
    expect(calls).toBe(MAX_JOB_ATTEMPTS);
    const row = defined(await getJob(t.db, id));
    expect(row.state).toBe("failed");
    expect(row.last_error).toBe("disk on fire");
  });

  it("a failing job does not block the jobs behind it", async () => {
    await enqueueJobs(t.db, [{ kind: "hash_batch" }, { kind: "thumb_prefetch" }]);
    let thumbs = 0;
    const stats = await runWorker(t.db, {
      handlers: {
        hash_batch: async () => {
          throw new Error("nope");
        },
        thumb_prefetch: async () => void (thumbs += 1),
      },
      yield: fastYield,
    });
    // The old chain would have aborted the whole sequence here.
    expect(thumbs).toBe(1);
    expect(stats.failed).toBe(1);
    expect(stats.succeeded).toBe(1);
  });

  it("parks a job with no registered handler instead of retrying it five times", async () => {
    const id = defined(await enqueueJob(t.db, { kind: "upload_asset", payload: { assetId: "a1" } }));
    await runWorker(t.db, { handlers: {}, yield: fastYield });
    expect(defined(await getJob(t.db, id)).state).toBe("failed");
    expect(defined(await getJob(t.db, id)).last_error).toContain("no handler");
  });

  it("stops on the job budget and leaves the rest claimable", async () => {
    await enqueueJobs(t.db, [
      { kind: "upload_asset", payload: { assetId: "a1" } },
      { kind: "upload_asset", payload: { assetId: "a2" } },
      { kind: "upload_asset", payload: { assetId: "a3" } },
    ]);
    const stats = await runWorker(t.db, {
      handlers: { upload_asset: async () => {} },
      yield: fastYield,
      maxJobs: 2,
    });
    expect(stats.processed).toBe(2);
    expect(stats.stoppedReason).toBe("budget");
    expect(
      (await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM job_queue WHERE state = 'pending'`)).c
    ).toBe(1);
  });
});

describe("job worker: cancellation", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    resetBootReclaimForTests();
  });
  afterEach(() => t.close());

  it("stops between jobs when the signal aborts", async () => {
    await enqueueJobs(t.db, [
      { kind: "upload_asset", payload: { assetId: "a1" } },
      { kind: "upload_asset", payload: { assetId: "a2" } },
      { kind: "upload_asset", payload: { assetId: "a3" } },
    ]);
    const controller = new AbortController();
    let ran = 0;
    const stats = await runWorker(t.db, {
      handlers: {
        upload_asset: async () => {
          ran += 1;
          if (ran === 2) controller.abort();
        },
      },
      signal: controller.signal,
      yield: fastYield,
    });

    expect(ran).toBe(2);
    expect(stats.stoppedReason).toBe("cancelled");
    // The third is untouched and the second went back to pending — nothing is
    // lost when the app is backgrounded mid-drain.
    expect(
      (await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM job_queue WHERE state = 'pending'`)).c
    ).toBe(2);
  });

  it("releases the in-flight job with its attempt refunded rather than failing it", async () => {
    const id = defined(await enqueueJob(t.db, { kind: "hash_batch" }));
    const controller = new AbortController();
    await runWorker(t.db, {
      handlers: {
        hash_batch: async ({ signal }) => {
          controller.abort();
          if (signal?.aborted) throw new Error("hash pass aborted");
        },
      },
      signal: controller.signal,
      yield: fastYield,
    });

    const row = defined(await getJob(t.db, id));
    expect(row.state).toBe("pending");
    expect(row.attempts).toBe(0); // refunded — cancellation is not the job's fault
    expect(row.last_error).toBeNull();
    expect(row.started_at).toBeNull();
  });

  it("does nothing at all when the signal is already aborted", async () => {
    await enqueueJob(t.db, { kind: "hash_batch" });
    const controller = new AbortController();
    controller.abort();
    let ran = 0;
    const stats = await runWorker(t.db, {
      handlers: { hash_batch: async () => void (ran += 1) },
      signal: controller.signal,
      yield: fastYield,
    });
    expect(ran).toBe(0);
    expect(stats.stoppedReason).toBe("cancelled");
  });

  it("hands the signal to the handler so long work can bail mid-flight", async () => {
    await enqueueJob(t.db, { kind: "device_scan", payload: { chunk: 0 } });
    const controller = new AbortController();
    let sawSignal = false;
    await runWorker(t.db, {
      handlers: {
        device_scan: async ({ signal }) => {
          sawSignal = signal != null;
          controller.abort();
        },
      },
      signal: controller.signal,
      yield: fastYield,
    });
    expect(sawSignal).toBe(true);
  });
});
