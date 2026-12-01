import { sql } from "drizzle-orm";
import { createTestDb, insertLocalAlbum, insertLocalAsset, type TestDb } from "@librephotos/local-db/testing";
import { enqueueBackups, setBackupConfig, type AppDatabase } from "@librephotos/local-db";
import { syncBackupOnly, syncDueJobs, type SyncAllOptions } from "@/sync/orchestrator";
import { createDrainWake, type WakeClock } from "@/sync/drain-wake";
import { resetBootReclaimForTests } from "@/sync/jobs/worker";
import { GATE_RETRY_MS } from "@/sync/jobs/types";
import { FakeSource, emptyStore } from "@/sync/__tests__/fake-source";

class Clock implements WakeClock<number> {
  at = 0;
  timers = new Map<number, { due: number; fire: () => void }>();
  next = 1;
  now() {
    return this.at;
  }
  setTimeout(fire: () => void, ms: number) {
    const handle = this.next;
    this.next += 1;
    this.timers.set(handle, { due: this.at + ms, fire });
    return handle;
  }
  clearTimeout(handle: number) {
    this.timers.delete(handle);
  }
  advanceTo(at: number) {
    this.at = at;
    for (const [handle, timer] of [...this.timers]) {
      if (timer.due > at) continue;
      this.timers.delete(handle);
      timer.fire();
    }
  }
}

async function addJob(db: AppDatabase, key: string, nextAttemptAt: number): Promise<void> {
  await db.run(
    sql`INSERT INTO job_queue (kind, dedupe_key, payload, state, priority, attempts, next_attempt_at, created_at)
        VALUES ('hash_batch', ${key}, NULL, 'pending', 0, 0, ${nextAttemptAt}, 0)`
  );
}

describe("the drain wake", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    resetBootReclaimForTests();
  });
  afterEach(() => t.close());

  it("starts a drain when the earliest waiting job becomes due", async () => {
    const clock = new Clock();
    clock.at = 1_000;
    const started: AppDatabase[] = [];
    const wake = createDrainWake((db) => started.push(db), clock);
    await addJob(t.db, "later", 61_000);
    await addJob(t.db, "much-later", 90_000);

    expect(await wake.arm(t.db)).toBe(61_000);
    clock.advanceTo(60_999);
    expect(started).toHaveLength(0);
    clock.advanceTo(61_000);
    expect(started).toEqual([t.db]);
  });

  it("keeps one timer however often it is armed, and none when nothing waits", async () => {
    const clock = new Clock();
    const wake = createDrainWake(() => undefined, clock);
    await addJob(t.db, "later", 5_000);

    await wake.arm(t.db);
    await wake.arm(t.db);
    expect(clock.timers.size).toBe(1);

    await t.db.run(sql`DELETE FROM job_queue WHERE true`);
    expect(await wake.arm(t.db)).toBeNull();
    expect(clock.timers.size).toBe(0);
  });

  it("arms at notBefore after a drain that ended with the upload waiting for Wi-Fi", async () => {
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "a1", hash: "h7" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    await enqueueBackups(t.db, 0);
    const seams: SyncAllOptions = {
      yield: () => Promise.resolve(),
      budgets: { uploadWindow: 1 },
      backupEnabled: () => Promise.resolve(true),
      hashBatch: async () => ({ hashed: 0, failed: 0, more: false }),
      uploadAsset: async () => ({ uploaded: false, skipped: false, gated: "wifi_required" }),
    };
    const before = Date.now();
    await syncBackupOnly(t.db, new FakeSource(emptyStore()), seams);
    const after = Date.now();
    const waiting = await t.db.get<{ next_attempt_at: number }>(
      sql`SELECT next_attempt_at FROM job_queue WHERE kind = 'upload_asset' AND state = 'pending'`
    );
    expect(waiting.next_attempt_at).toBeGreaterThanOrEqual(before + GATE_RETRY_MS);
    expect(waiting.next_attempt_at).toBeLessThanOrEqual(after + GATE_RETRY_MS);

    const clock = new Clock();
    clock.at = after;
    const started: AppDatabase[] = [];
    const wake = createDrainWake((db) => started.push(db), clock);

    expect(await wake.arm(t.db)).toBe(waiting.next_attempt_at);
    clock.advanceTo(waiting.next_attempt_at);
    expect(started).toEqual([t.db]);
  });

  it("wakes only the jobs that are due: ten minutes of waiting for Wi-Fi run no camera-roll scan", async () => {
    await setBackupConfig(t.db, { enabled: true, wifiOnly: true });
    await insertLocalAsset(t.db, { id: "a1", hash: "h7" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    await enqueueBackups(t.db, 0);
    let scans = 0;
    let hashes = 0;
    let gated = 0;
    const seams: SyncAllOptions = {
      yield: () => Promise.resolve(),
      budgets: { uploadWindow: 1 },
      backupEnabled: () => Promise.resolve(true),
      scanChunk: async () => {
        scans += 1;
        return { complete: true, added: 0, scanned: 0 };
      },
      hashBatch: async () => {
        hashes += 1;
        return { hashed: 0, failed: 0, more: false };
      },
      uploadAsset: async () => {
        gated += 1;
        return { uploaded: false, skipped: false, gated: "wifi_required" };
      },
    };
    await syncBackupOnly(t.db, new FakeSource(emptyStore()), seams);
    scans = 0;
    hashes = 0;
    gated = 0;

    for (let minute = 1; minute <= 10; minute += 1) {
      await t.db.run(sql`UPDATE job_queue SET next_attempt_at = 0 WHERE kind = 'upload_asset' AND state = 'pending'`);
      await syncDueJobs(t.db, new FakeSource(emptyStore()), seams);
    }

    expect(gated).toBe(10);
    expect(scans).toBe(0);
    expect(hashes).toBe(0);
    const live = await t.db.all<{ kind: string }>(sql`SELECT kind FROM job_queue WHERE state = 'pending'`);
    expect(live.map((j) => j.kind)).toEqual(["upload_asset"]);
  });
});
