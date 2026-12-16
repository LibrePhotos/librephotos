import { sql } from "drizzle-orm";
import {
  OUTBOX_BACKOFF_MS,
  OUTBOX_MAX_ATTEMPTS,
  claimOutboxEntry,
  completeOutboxEntry,
  countOutboxWithError,
  countStuckOutbox,
  discardOutboxWithError,
  discardStuckOutbox,
  enqueueOutboxEntry,
  isOutboxEntrySuperseded,
  outboxCounts,
  outboxEntries,
  outboxPayload,
  rejectOutboxEntry,
  requeueOutboxEntry,
  resetInflightOutbox,
  retryOutboxEntry,
  retryStuckOutbox,
  rewriteOutboxEntry,
} from "../queries/outbox";
import { createTestDb, type TestDb } from "../testing";

describe("outbox", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("claims the oldest entry once and deletes it when done", async () => {
    const a = await enqueueOutboxEntry(t.db, "desktop_rating", { hash: "h1", rating: 3 }, { now: 1 });
    await enqueueOutboxEntry(t.db, "desktop_caption", { hash: "h1", caption: "x" }, { now: 2 });
    const first = await claimOutboxEntry(t.db, 10);
    expect(first).toMatchObject({ id: a, kind: "desktop_rating", state: "inflight", attempts: 0 });
    expect(first && outboxPayload(first)).toEqual({ hash: "h1", rating: 3 });
    expect((await claimOutboxEntry(t.db, 10))?.kind).toBe("desktop_caption");
    expect(await claimOutboxEntry(t.db, 10)).toBeNull();
    await completeOutboxEntry(t.db, a);
    expect(await outboxCounts(t.db)).toEqual({ pending: 0, inflight: 1, failed: 0, rejected: 0 });
  });

  it("keeps only the newest write per key", async () => {
    await enqueueOutboxEntry(t.db, "desktop_rating", { rating: 1 }, { key: "h1" });
    await enqueueOutboxEntry(t.db, "desktop_rating", { rating: 2 }, { key: "h2" });
    await enqueueOutboxEntry(t.db, "desktop_rating", { rating: 5 }, { key: "h1" });
    await enqueueOutboxEntry(t.db, "desktop_caption", { caption: "c" }, { key: "h1" });
    const entries = await outboxEntries(t.db, ["desktop_rating", "desktop_caption"]);
    expect(entries.map((e) => outboxPayload(e))).toEqual([{ rating: 2 }, { rating: 5 }, { caption: "c" }]);
  });

  it("knows when a newer write of the same key is waiting", async () => {
    const old = await enqueueOutboxEntry(t.db, "desktop_edit", { rating: 2 }, { key: "h1" });
    await claimOutboxEntry(t.db, 0);
    await enqueueOutboxEntry(t.db, "desktop_edit", { rating: 4 }, { key: "h2" });
    expect(await isOutboxEntrySuperseded(t.db, old)).toBe(false);
    await enqueueOutboxEntry(t.db, "desktop_edit", { rating: 4 }, { key: "h1" });
    expect(await isOutboxEntrySuperseded(t.db, old)).toBe(true);
  });

  it("drops a failed write that a newer one of the same key replaced while it was in flight", async () => {
    const old = await enqueueOutboxEntry(t.db, "desktop_rating", { rating: 2 }, { key: "h1" });
    expect((await claimOutboxEntry(t.db, 0))?.id).toBe(old);
    const newer = await enqueueOutboxEntry(t.db, "desktop_rating", { rating: 4 }, { key: "h1" });
    await retryOutboxEntry(t.db, old, "offline", 0);
    const other = await enqueueOutboxEntry(t.db, "desktop_rating", { rating: 1 }, { key: "h2" });
    await claimOutboxEntry(t.db, 0);
    await claimOutboxEntry(t.db, 0);
    await rejectOutboxEntry(t.db, other, "400");
    expect((await outboxEntries(t.db, ["desktop_rating"])).map((e) => [e.id, e.state])).toEqual([
      [newer, "inflight"],
      [other, "rejected"],
    ]);
  });

  it("backs off after a failure and gives up after the last attempt", async () => {
    const id = await enqueueOutboxEntry(t.db, "k", { a: 1 });
    await claimOutboxEntry(t.db, 0);
    await retryOutboxEntry(t.db, id, "offline", 1000);
    expect(await claimOutboxEntry(t.db, 1000 + OUTBOX_BACKOFF_MS - 1)).toBeNull();
    expect((await claimOutboxEntry(t.db, 1000 + OUTBOX_BACKOFF_MS))?.id).toBe(id);
    await retryOutboxEntry(t.db, id, "offline", 2000);
    expect(await claimOutboxEntry(t.db, 2000 + 2 * OUTBOX_BACKOFF_MS - 1)).toBeNull();
    for (let i = 2; i < OUTBOX_MAX_ATTEMPTS; i++) await retryOutboxEntry(t.db, id, "offline", 0);
    expect(await claimOutboxEntry(t.db, Number.MAX_SAFE_INTEGER)).toBeNull();
    expect(await outboxCounts(t.db, ["k"])).toEqual({ pending: 0, inflight: 0, failed: 1, rejected: 0 });
    expect(await retryStuckOutbox(t.db)).toBe(1);
    expect((await claimOutboxEntry(t.db, 0))?.attempts).toBe(0);
  });

  it("parks a rejected entry, puts back a requeued one and recovers inflight ones", async () => {
    const a = await enqueueOutboxEntry(t.db, "k", 1);
    const b = await enqueueOutboxEntry(t.db, "k", 2);
    await claimOutboxEntry(t.db);
    await rejectOutboxEntry(t.db, a, "400 bad");
    expect(await outboxCounts(t.db, ["other"])).toEqual({ pending: 0, inflight: 0, failed: 0, rejected: 0 });
    expect(await outboxCounts(t.db)).toMatchObject({ rejected: 1, pending: 1 });
    await claimOutboxEntry(t.db);
    await requeueOutboxEntry(t.db, b);
    expect((await claimOutboxEntry(t.db))?.id).toBe(b);
    expect(await resetInflightOutbox(t.db)).toBe(1);
    expect((await outboxEntries(t.db, ["k"])).map((e) => [e.id, e.state, e.last_error])).toEqual([
      [a, "rejected", "400 bad"],
      [b, "pending", null],
    ]);
  });

  it("claims only the entries of the given account, past older entries of another one", async () => {
    const mine = { kind: "edit", match: { server: "https://a.example", userId: 2 } };
    const foreign = await enqueueOutboxEntry(t.db, "edit", { server: "https://b.example", userId: 2 }, { key: "x" });
    const other = await enqueueOutboxEntry(t.db, "edit", { server: "https://a.example", userId: 3 }, { key: "y" });
    const own = await enqueueOutboxEntry(t.db, "edit", { server: "https://a.example", userId: 2 }, { key: "z" });
    await enqueueOutboxEntry(t.db, "other", { server: "https://a.example", userId: 2 }, { key: "w" });
    expect((await claimOutboxEntry(t.db, 0, mine))?.id).toBe(own);
    expect(await claimOutboxEntry(t.db, 0, mine)).toBeNull();
    expect((await claimOutboxEntry(t.db, 0, { kind: "edit", match: { server: "https://a.example", userId: 3 } }))?.id).toBe(other);
    expect((await claimOutboxEntry(t.db, 0))?.id).toBe(foreign);
    await expect(claimOutboxEntry(t.db, 0, { kind: "edit", match: { "a') OR 1=1 --": 1 } })).rejects.toThrow();
  });

  it("retries without counting an attempt when asked to, backing off up to a cap", async () => {
    const id = await enqueueOutboxEntry(t.db, "k", { a: 1 });
    const waits: number[] = [];
    for (let i = 0; i < OUTBOX_MAX_ATTEMPTS + 2; i++) {
      const now = i * 100 * OUTBOX_BACKOFF_MS;
      expect((await claimOutboxEntry(t.db, now))?.id).toBe(id);
      await retryOutboxEntry(t.db, id, "offline", now, OUTBOX_BACKOFF_MS, { countAttempt: false });
      const [entry] = await outboxEntries(t.db, ["k"]);
      waits.push(((entry?.next_attempt_at ?? 0) - now) / OUTBOX_BACKOFF_MS);
    }
    expect(waits).toEqual([1, 2, 4, 8, 16, 32, 64, 64, 64, 64]);
    const [entry] = await outboxEntries(t.db, ["k"]);
    expect(entry).toMatchObject({ state: "failed", attempts: 0, last_error: "offline" });
    expect(entry && outboxPayload(entry)).toEqual({ a: 1 });
    expect(await t.db.get(sql`SELECT retries FROM outbox`)).toEqual({ retries: OUTBOX_MAX_ATTEMPTS + 2 });
  });

  it("counts and discards the entries that will not be sent on their own", async () => {
    const refused = await enqueueOutboxEntry(t.db, "k", 1);
    const gaveUp = await enqueueOutboxEntry(t.db, "k", 2);
    const retrying = await enqueueOutboxEntry(t.db, "k", 3);
    await rejectOutboxEntry(t.db, refused, "400");
    for (let i = 0; i < OUTBOX_MAX_ATTEMPTS; i++) await retryOutboxEntry(t.db, gaveUp, "500", 0);
    await retryOutboxEntry(t.db, retrying, "500", 0);
    expect(await countStuckOutbox(t.db, "k")).toEqual({ refused: 1, gaveUp: 1 });
    expect(await discardStuckOutbox(t.db, "k")).toBe(2);
    expect((await outboxEntries(t.db, ["k"])).map((e) => e.id)).toEqual([retrying]);
  });

  it("rewrites an entry once it is known whose it is, and discards only the parked ones", async () => {
    const old = await enqueueOutboxEntry(t.db, "edit", { md5: "m", userId: 2 });
    const other = await enqueueOutboxEntry(t.db, "edit", { md5: "n", userId: 3 });
    const refused = await enqueueOutboxEntry(t.db, "edit", { server: "s", userId: 2 }, { key: "k2" });
    await rejectOutboxEntry(t.db, other, "parked");
    await rejectOutboxEntry(t.db, refused, "400");
    expect(await rewriteOutboxEntry(t.db, old, { server: "s", userId: 2 }, "k1")).toBe(true);
    expect((await claimOutboxEntry(t.db, 0, { kind: "edit", match: { server: "s", userId: 2 } }))?.id).toBe(old);
    expect(await rewriteOutboxEntry(t.db, old, { server: "t", userId: 2 }, "k1")).toBe(false);
    expect(await countOutboxWithError(t.db, "edit", "parked")).toBe(1);
    expect(await discardOutboxWithError(t.db, "edit", "parked")).toBe(1);
    expect((await outboxEntries(t.db, ["edit"])).map((e) => e.id)).toEqual([old, refused]);
  });
});
