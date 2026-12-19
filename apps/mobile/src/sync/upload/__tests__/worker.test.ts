/**
 * @jest-environment node
 */
import { sql } from "drizzle-orm";
import { createTestDb, insertLocalAlbum, insertLocalAsset, type TestDb } from "@librephotos/local-db/testing";
import { ACCESS_LOST, ACCESS_LOST_RETRY_MS, enqueueBackups, nextEligible } from "@librephotos/local-db";
import { ApiError, ForeignAnswerError, markNetworkFailure } from "@librephotos/api-client";
import { runUploadItem, runUploadQueue, SERVER_UNREACHABLE } from "../worker";
import { evaluateGate, makeUploadGate, type DeviceProbe } from "../gate";
import { HttpError, type UploadCompleteInput, type UploadFileInput, type UploadTransport } from "../transport";

/** A scriptable transport recording calls + completion payloads. */
class FakeTransport implements UploadTransport {
  existsSet = new Set<string>();
  failUploadFor = new Set<string>();
  uploads: UploadFileInput[] = [];
  completes: UploadCompleteInput[] = [];
  async exists(hash: string) {
    return this.existsSet.has(hash);
  }
  async uploadFile(input: UploadFileInput) {
    this.uploads.push(input);
    if (this.failUploadFor.has(input.assetId)) throw new Error("network down");
    return { uploadId: `up-${input.assetId}` };
  }
  async complete(input: UploadCompleteInput) {
    this.completes.push(input);
    return { photoId: `photo-${input.uploadId}` };
  }
}

async function seedQueued(t: TestDb, id: string, hash: string, created = 111, modified = 222): Promise<void> {
  await insertLocalAsset(t.db, { id, hash, createdAt: created });
  await t.db.run(sql`UPDATE local_asset SET modified_at = ${modified} WHERE id = ${id}`);
  await insertLocalAlbum(t.db, { id: `alb-${id}`, backupSelection: 1, assetIds: [id] });
}
async function stateOf(t: TestDb, id: string): Promise<string> {
  return (await t.db.get<{ state: string }>(sql`SELECT state FROM upload_queue WHERE asset_id = ${id}`)).state;
}
async function hashOf(t: TestDb, id: string): Promise<string | null> {
  return (await t.db.get<{ hash: string | null }>(sql`SELECT hash FROM local_asset WHERE id = ${id}`)).hash;
}

const okProbe: DeviceProbe = { read: async () => ({ onWifi: true, online: true, charging: true }) };

describe("upload worker", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  it("uploads a pending item and completes with device timestamps (#614)", async () => {
    await seedQueued(t, "a1", "h1", 1700000000000, 1700000009999);
    await enqueueBackups(t.db);
    const transport = new FakeTransport();

    const res = await runUploadQueue(t.db, { userId: 5, transport, now: () => 1_000 });

    expect(res.uploaded).toBe(1);
    expect(await stateOf(t, "a1")).toBe("done");
    // Completion carries the device capture/modify times + raw md5 (userId stripped).
    expect(transport.completes[0]).toMatchObject({
      uploadId: "up-a1",
      md5: "h1", // hash "h1" has no "5" suffix to strip
      userId: 5,
      deviceCreatedAt: 1700000000000,
      deviceModifiedAt: 1700000009999,
    });
  });

  it("keeps the photo id the completion answered, to follow it into the mirror (#2740)", async () => {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    await runUploadQueue(t.db, { userId: 5, transport: new FakeTransport(), now: () => 1_000 });
    const row = await t.db.get<{ server_photo_id: string | null; server_ready_at: number | null }>(
      sql`SELECT server_photo_id, server_ready_at FROM upload_queue WHERE asset_id = 'a1'`
    );
    expect(row).toEqual({ server_photo_id: "photo-up-a1", server_ready_at: null });
  });

  it("strips the userId suffix from the hash for the md5 checksum", async () => {
    await seedQueued(t, "a1", "abc123def5");
    await enqueueBackups(t.db);
    const transport = new FakeTransport();
    await runUploadQueue(t.db, { userId: 5, transport, now: () => 1_000 });
    expect(transport.completes[0].md5).toBe("abc123def");
  });

  it("skips an item the server already has (exists check)", async () => {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const transport = new FakeTransport();
    transport.existsSet.add("h1");

    const res = await runUploadQueue(t.db, { userId: 1, transport, now: () => 1_000 });
    expect(res.skipped).toBe(1);
    expect(res.uploaded).toBe(0);
    expect(transport.uploads).toHaveLength(0);
    expect(await stateOf(t, "a1")).toBe("skipped_exists");
  });

  it("notifies onUploaded so a photos delta can be pulled", async () => {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const uploaded: string[] = [];
    await runUploadQueue(t.db, {
      userId: 1,
      transport: new FakeTransport(),
      now: () => 1_000,
      onUploaded: (id) => uploaded.push(id),
    });
    expect(uploaded).toEqual(["a1"]);
  });

  it("marks a failed upload and applies exponential backoff", async () => {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const transport = new FakeTransport();
    transport.failUploadFor.add("a1");

    const res = await runUploadQueue(t.db, { userId: 1, transport, now: () => 1_000, backoffBase: 100 });
    expect(res.failed).toBe(1);
    const row = await t.db.get<{ state: string; attempts: number; next_attempt_at: number; last_error: string }>(
      sql`SELECT state, attempts, next_attempt_at, last_error FROM upload_queue WHERE asset_id = 'a1'`
    );
    expect(row.state).toBe("failed");
    expect(row.attempts).toBe(1);
    expect(row.next_attempt_at).toBe(1_000 + 100 * 2); // base * 2^attempts
    expect(row.last_error).toContain("network down");
  });

  it("stops immediately when the wifi/charging gate blocks", async () => {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const transport = new FakeTransport();
    const offWifi: DeviceProbe = { read: async () => ({ onWifi: false, online: true, charging: true }) };
    const gate = makeUploadGate({ wifiOnly: true, chargingOnly: false }, offWifi);

    const res = await runUploadQueue(t.db, { userId: 1, transport, gate, now: () => 1_000 });
    expect(res.stoppedReason).toBe("gated");
    expect(res.gateReason).toBe("wifi_required");
    expect(transport.uploads).toHaveLength(0);
    expect(await stateOf(t, "a1")).toBe("pending");
  });

  it("honours the per-run item budget", async () => {
    await seedQueued(t, "a1", "h1");
    await seedQueued(t, "a2", "h2");
    await seedQueued(t, "a3", "h3");
    await enqueueBackups(t.db);
    const res = await runUploadQueue(t.db, {
      userId: 1,
      transport: new FakeTransport(),
      gate: makeUploadGate({ wifiOnly: false, chargingOnly: false }, okProbe),
      maxItems: 2,
      now: () => 1_000,
    });
    expect(res.uploaded).toBe(2);
    expect(res.stoppedReason).toBe("budget");
  });
});

/* ---------------------------------------------------------------------- *
 * iCloud-only assets: one download, shared between hashing and uploading
 * ---------------------------------------------------------------------- */

/** Records every fetch, so "downloaded twice" is a failing assertion. */
function fakeMaterializer(md5 = "cloud-md5") {
  const calls: string[] = [];
  return {
    calls,
    fn: async (a: { id: string }) => {
      calls.push(a.id);
      return { uri: `file:///tmp/${a.id}.jpg`, md5 };
    },
  };
}

/** A selected asset the hash pass parked: no hash, bytes still in iCloud. */
async function seedDeferred(t: TestDb, id: string): Promise<void> {
  await insertLocalAsset(t.db, { id, hash: null, hashState: "icloud" });
  await insertLocalAlbum(t.db, { id: `alb-${id}`, backupSelection: 1, assetIds: [id] });
}

describe("upload worker — iCloud-deferred assets", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  it("fetches the original ONCE and uses those bytes for hash, dedupe and upload", async () => {
    await seedDeferred(t, "cloud");
    expect(await enqueueBackups(t.db)).toBe(1);
    const transport = new FakeTransport();
    const mat = fakeMaterializer();

    const res = await runUploadItem(t.db, "cloud", {
      userId: 7,
      transport,
      materialize: mat.fn,
      now: () => 1_000,
    });

    expect(res.uploaded).toBe(true);
    // One download, not one to hash and another to upload.
    expect(mat.calls).toEqual(["cloud"]);
    // The hash is persisted, in LibrePhotos' md5+userId form, and the parking
    // is cleared — a later run must not re-download this.
    expect(
      await t.db.get<{ hash: string; hash_state: string | null; }>(sql`SELECT hash, hash_state FROM local_asset WHERE id = 'cloud'`)
    ).toEqual({ hash: "cloud-md57", hash_state: null });
    // The upload reads the already-materialised file, and carries the md5 the
    // fetch measured so the transport need not read the same bytes again.
    expect(transport.uploads[0]).toMatchObject({ uri: "file:///tmp/cloud.jpg", md5: "cloud-md5" });
    expect(transport.completes[0]).toMatchObject({ md5: "cloud-md5", userId: 7 });
  });

  it("still runs the exists check — with the hash it just learned", async () => {
    await seedDeferred(t, "cloud");
    await enqueueBackups(t.db);
    const transport = new FakeTransport();
    transport.existsSet.add("cloud-md57"); // the server already has these bytes
    const mat = fakeMaterializer();

    const res = await runUploadItem(t.db, "cloud", {
      userId: 7,
      transport,
      materialize: mat.fn,
      now: () => 1_000,
    });

    expect(res.skipped).toBe(true);
    expect(transport.uploads).toHaveLength(0);
    expect(await stateOf(t, "cloud")).toBe("skipped_exists");
    // The download could not be avoided (no hash means no dedupe key), but the
    // hash it produced is kept so nothing repeats the trip.
    expect(await hashOf(t, "cloud")).toBe("cloud-md57");
  });

  it("does not re-download on the next run — the stored hash takes over", async () => {
    await seedDeferred(t, "cloud");
    await enqueueBackups(t.db);
    const mat = fakeMaterializer();
    await runUploadItem(t.db, "cloud", {
      userId: 7,
      transport: new FakeTransport(),
      materialize: mat.fn,
      now: () => 1_000,
    });

    // Requeue the same asset (e.g. the server row went away) and run again.
    await t.db.run(sql`UPDATE upload_queue SET state = 'pending' WHERE asset_id = 'cloud'`);
    await runUploadItem(t.db, "cloud", {
      userId: 7,
      transport: new FakeTransport(),
      materialize: mat.fn,
      now: () => 2_000,
    });

    expect(mat.calls).toEqual(["cloud"]); // still exactly one fetch, ever
  });

  it("fails with a message a human can read when the download does not come back", async () => {
    await seedDeferred(t, "cloud");
    await enqueueBackups(t.db);

    const res = await runUploadItem(t.db, "cloud", {
      userId: 7,
      transport: new FakeTransport(),
      materialize: async () => null,
      now: () => 1_000,
      backoffBase: 100,
    });

    expect(res.failed).toBe(true);
    expect(res.error).toContain("iCloud");
    expect(await stateOf(t, "cloud")).toBe("failed");
  });

  it("lets a locally-hashed asset overtake an iCloud one in the queue", async () => {
    // The iCloud asset is enqueued first, so only an explicit ordering rule
    // keeps a network fetch from parking the serial queue ahead of a photo that
    // is sitting right there on the disk.
    await seedDeferred(t, "cloud");
    await enqueueBackups(t.db, 1_000);
    await seedQueued(t, "local", "h-local");
    await enqueueBackups(t.db, 2_000);

    expect((await nextEligible(t.db, 3_000))?.asset_id).toBe("local");
  });
});

describe("gate policy", () => {
  it("blocks offline, wifi-required, and charging-required states", async () => {
    expect(evaluateGate({ wifiOnly: false, chargingOnly: false }, { onWifi: false, online: false, charging: false }))
      .toEqual({ allowed: false, reason: "offline" });
    expect(evaluateGate({ wifiOnly: true, chargingOnly: false }, { onWifi: false, online: true, charging: true }))
      .toEqual({ allowed: false, reason: "wifi_required" });
    expect(evaluateGate({ wifiOnly: false, chargingOnly: true }, { onWifi: true, online: true, charging: false }))
      .toEqual({ allowed: false, reason: "charging_required" });
    expect(evaluateGate({ wifiOnly: true, chargingOnly: true }, { onWifi: true, online: true, charging: true }))
      .toEqual({ allowed: true });
  });
});

describe("a stopped run", () => {
  const never = () => new Promise<never>(() => undefined);

  it.each([
    ["the exists check", { exists: never }],
    ["the file's transfer", { uploadFile: never }],
    ["the completion", { complete: never }],
  ])("does not wait for %s, and leaves the photo queued", async (_name, hung) => {
    const t = createTestDb();
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const stop = new AbortController();
    const transport = Object.assign(new FakeTransport(), hung);

    const run = runUploadItem(t.db, "a1", { userId: 5, transport, now: () => 1_000, signal: stop.signal });
    await new Promise((resolve) => setTimeout(resolve, 20));
    stop.abort();

    await expect(run).rejects.toThrow("upload worker aborted");
    expect(await stateOf(t, "a1")).toBe("pending");
    t.close();
  });

  it("does not wait for an original that iCloud does not deliver", async () => {
    const t = createTestDb();
    await seedQueued(t, "a1", "h1");
    await t.db.run(sql`UPDATE local_asset SET hash = NULL, hash_state = 'icloud' WHERE id = 'a1'`);
    await enqueueBackups(t.db);
    const stop = new AbortController();
    const transport = new FakeTransport();

    const run = runUploadItem(t.db, "a1", { userId: 5, transport, materialize: never, signal: stop.signal });
    await new Promise((resolve) => setTimeout(resolve, 20));
    stop.abort();

    await expect(run).rejects.toThrow("upload worker aborted");
    expect(transport.uploads).toEqual([]);
    t.close();
  });
});

describe("an upload that fails while the server cannot be reached (#3277)", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  class RefusingTransport extends FakeTransport {
    constructor(private readonly refusal: () => unknown) {
      super();
    }
    override async uploadFile(input: UploadFileInput): Promise<{ uploadId: string }> {
      this.uploads.push(input);
      throw this.refusal();
    }
  }

  const portalPage = () => new ApiError(403, "/upload/", "upload failed: HTTP 403 — <html>Sign in</html>", undefined);
  const serverRefusal = () =>
    new ApiError(403, "/upload/", "upload failed: HTTP 403 — No scan directory configured", {
      detail: "No scan directory configured",
    });

  async function queueRow(id: string) {
    return await t.db.get<{ state: string; attempts: number; next_attempt_at: number | null }>(
      sql`SELECT state, attempts, next_attempt_at FROM upload_queue WHERE asset_id = ${id}`
    );
  }

  async function run(refusal: () => unknown, serverAnswers: () => Promise<boolean>) {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const transport = new RefusingTransport(refusal);
    const result = await runUploadQueue(t.db, { userId: 1, transport, now: () => 1_000, serverAnswers });
    return { result, transport };
  }

  it.each([
    ["the connection drops", () => markNetworkFailure(new TypeError("Network request failed"))],
    ["a gateway says the server is down", () => new ApiError(502, "/upload/", "upload failed: HTTP 502")],
  ])("does not count a try when %s, and stops the run", async (_name, refusal) => {
    const { result, transport } = await run(refusal, async () => false);

    expect(result).toMatchObject({ failed: 0, stoppedReason: "outage" });
    expect(transport.uploads).toHaveLength(1);
    expect(await queueRow("a1")).toEqual({ state: "pending", attempts: 0, next_attempt_at: null });
  });

  it("counts a try when the connection to the same photo drops again while the server answers", async () => {
    let asked = 0;
    const { result } = await run(
      () => markNetworkFailure(new TypeError("Connection reset")),
      async () => {
        asked += 1;
        return true;
      }
    );

    expect(asked).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.stoppedReason).not.toBe("outage");
    expect(await queueRow("a1")).toMatchObject({ state: "failed", attempts: 1 });
  });

  it("does not ask the server when the exists check itself lost the connection", async () => {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const transport = new FakeTransport();
    transport.exists = async () => {
      throw markNetworkFailure(new TypeError("Network request failed"));
    };
    let asked = 0;
    const result = await runUploadQueue(t.db, {
      userId: 1,
      transport,
      now: () => 1_000,
      serverAnswers: async () => {
        asked += 1;
        return true;
      },
    });

    expect(asked).toBe(0);
    expect(result).toMatchObject({ failed: 0, stoppedReason: "outage" });
    expect(await queueRow("a1")).toMatchObject({ state: "pending", attempts: 0 });
  });

  it("refuses a photo whose part the proxy finds too large, even while the server is away", async () => {
    const { result } = await run(() => new HttpError("upload failed: HTTP 413", 413), async () => false);

    expect(result.failed).toBe(1);
    expect(result.stoppedReason).not.toBe("outage");
    expect((await queueRow("a1"))?.state).not.toBe("pending");
  });

  it("does not count a try when a captive portal's page answers and the server does not", async () => {
    const { result } = await run(portalPage, async () => false);

    expect(result.failed).toBe(0);
    expect(await queueRow("a1")).toMatchObject({ state: "pending", attempts: 0 });
  });

  it("does not count a try when a portal's page answers the upload with a 200", async () => {
    const { result } = await run(() => new ForeignAnswerError("upload", "the answer names no upload_id"), async () => false);

    expect(result.failed).toBe(0);
    expect(await queueRow("a1")).toMatchObject({ state: "pending", attempts: 0 });
  });

  it("counts a try when a page answers but the server is up", async () => {
    const { result } = await run(portalPage, async () => true);

    expect(result.failed).toBe(1);
    expect(await queueRow("a1")).toMatchObject({ state: "failed", attempts: 1 });
  });

  it("counts a try the server refused itself, without asking it again", async () => {
    let asked = 0;
    const { result } = await run(serverRefusal, async () => {
      asked += 1;
      return false;
    });

    expect(result.failed).toBe(1);
    expect(asked).toBe(0);
    expect(await queueRow("a1")).toMatchObject({ state: "failed", attempts: 1 });
  });

  it("says the server is unreachable for a single upload, as a wait and not a failure", async () => {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const transport = new RefusingTransport(() => markNetworkFailure(new TypeError("Network request failed")));

    const result = await runUploadItem(t.db, "a1", { userId: 1, transport, now: () => 1_000 });

    expect(result).toEqual({ uploaded: false, skipped: false, failed: false, gated: SERVER_UNREACHABLE });
    expect(await queueRow("a1")).toMatchObject({ state: "pending", attempts: 0 });
  });
});

describe("a photo the app can no longer read after access was narrowed to selected photos", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  const row = (id: string) =>
    t.db.get<{ state: string; attempts: number; last_error: string | null; next_attempt_at: number | null }>(
      sql`SELECT state, attempts, last_error, next_attempt_at FROM upload_queue WHERE asset_id = ${id}`
    );

  it("waits without an attempt and says why", async () => {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const transport = new FakeTransport();
    transport.failUploadFor.add("a1");

    const res = await runUploadItem(t.db, "a1", {
      userId: 1,
      transport,
      mediaAccess: async () => "limited",
      now: () => 1_000,
    });

    expect(res).toMatchObject({ failed: false, waitsForAccess: true });
    expect(await row("a1")).toEqual({
      state: "pending",
      attempts: 0,
      last_error: ACCESS_LOST,
      next_attempt_at: 1_000 + ACCESS_LOST_RETRY_MS,
    });
  });

  it("waits when it cannot read a photo it has to hash first", async () => {
    await seedDeferred(t, "v1");
    await enqueueBackups(t.db);

    const res = await runUploadItem(t.db, "v1", {
      userId: 1,
      transport: new FakeTransport(),
      materialize: async () => null,
      mediaAccess: async () => "limited",
      now: () => 1_000,
    });

    expect(res.waitsForAccess).toBe(true);
    expect((await row("v1"))?.state).toBe("pending");
  });

  it("still fails while the app can read every photo", async () => {
    await seedQueued(t, "a1", "h1");
    await enqueueBackups(t.db);
    const transport = new FakeTransport();
    transport.failUploadFor.add("a1");

    const res = await runUploadItem(t.db, "a1", {
      userId: 1,
      transport,
      mediaAccess: async () => "all",
      now: () => 1_000,
    });

    expect(res.failed).toBe(true);
    expect((await row("a1"))?.state).toBe("failed");
  });
});
