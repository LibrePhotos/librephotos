import { fireEvent, waitFor } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { SyncStatusScreen } from "./SyncStatusScreen";
import { renderWithDb, settleDb } from "@/test/test-utils";
import {
  createTestDb,
  insertLocalAsset,
  remotePhoto,
  seedRemotePhotos,
  type TestDb,
} from "@librephotos/local-db/testing";
import { appendSyncLog, upsertSyncState } from "@librephotos/local-db";
import { enqueueOutbox, MAX_ATTEMPTS } from "@/mutations/outbox";
import { favoritePhotos } from "@/mutations/actions";
import { claimNextJob, enqueueJob, enqueueJobs, failJob } from "@/sync/jobs/queue";
import { MAX_JOB_ATTEMPTS } from "@/sync/jobs/types";
import { useAuthStore } from "@/stores/auth";
import { useSyncStore } from "@/stores/sync";
import { defined } from "@/test/defined";
import { runSync } from "@/sync/run";

jest.mock("@/sync/run", () => ({ runSync: jest.fn(async () => null), repair: jest.fn(async () => null) }));
jest.mock("@/features/backup/photoAccess", () => ({ askForPhotoAccess: jest.fn(async () => false) }));

describe("SyncStatusScreen", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useSyncStore.setState({ running: false, progress: null, lastError: null });
  });
  afterEach(() => t.close());

  it("renders the per-entity table + counts + log from fixture state", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "a", imageHash: "hashA", timestamp: Date.UTC(2024, 0, 2) }),
      remotePhoto({ id: "b", imageHash: "hashB", timestamp: Date.UTC(2024, 0, 3) }),
    ]);
    await upsertSyncState(t.db, "photo", {
      status: "done",
      last_full_sync: Date.UTC(2024, 0, 4),
      cursor_modified: Date.UTC(2024, 0, 3),
      progress_current: 2,
      progress_total: 2,
    });
    await appendSyncLog(t.db, { op: "seed", entity: "photo", applied: 2, message: "1 page(s)" });

    const { getByTestId, queryByTestId } = await renderWithDb(<SyncStatusScreen />, t.db);
    expect(queryByTestId("sync-entity-photo")).toBeNull();
    fireEvent.press(getByTestId("sync-details-toggle"));

    await waitFor(() => {
      expect(getByTestId("sync-status-title")).toBeTruthy();
      // Photo entity row shows its local count (2).
      const row = getByTestId("sync-entity-photo");
      expect(row).toBeTruthy();
      // Log is non-empty.
      expect(queryByTestId("sync-log-empty")).toBeNull();
      // Action buttons are present.
      expect(getByTestId("sync-repair-button")).toBeTruthy();
      expect(getByTestId("sync-now-button")).toBeTruthy();
    });
  });

  it("shows the outbox pending badge when mutations are queued", async () => {
    await enqueueOutbox(t.db, "favorite", { imageHashes: ["hashA"], favorite: true });
    await enqueueOutbox(t.db, "hide", { imageHashes: ["hashB"], hidden: true });
    const { getByTestId } = await renderWithDb(<SyncStatusScreen />, t.db);
    await waitFor(() => {
      expect(getByTestId("outbox-badge")).toBeTruthy();
      expect(getByTestId("outbox-badge").props.children).toHaveProperty("props.children", 2);
    });
  });

  it("offers Retry and Discard for changes that couldn't be sent, and Discard puts the server value back", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "a", imageHash: "hashA" })]);
    await favoritePhotos(t.db, { imageHashes: ["hashA"], favorite: true });
    await t.db.run(sql`UPDATE outbox SET state = 'failed', attempts = ${MAX_ATTEMPTS}`);
    const { getByTestId, findByText } = await renderWithDb(<SyncStatusScreen />, t.db);

    expect(await findByText("1 change couldn't be sent")).toBeTruthy();
    expect(getByTestId("outbox-parked-retry")).toBeTruthy();
    fireEvent.press(getByTestId("outbox-parked-discard"));

    await settleDb();
    const row = await t.db.get<{ f: number; c: number }>(
      sql`SELECT is_favorite AS f, (SELECT COUNT(*) FROM outbox) AS c FROM remote_photo WHERE id = 'a'`
    );
    expect(row).toEqual({ f: 0, c: 0 });
    await waitFor(() => expect(jest.mocked(runSync).mock.lastCall?.[1]).toMatchObject({ reason: "manual" }));
  });

  it("reports all-synced when the outbox is empty", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<SyncStatusScreen />, t.db);
    expect(getByTestId("sync-headline")).toHaveTextContent("Up to date");
    fireEvent.press(getByTestId("sync-details-toggle"));
    await waitFor(() => {
      expect(queryByTestId("outbox-badge")).toBeNull();
      expect(getByTestId("outbox-summary")).toBeTruthy();
    });
  });

  it("shows the live progress bar while a run is in flight", async () => {
    useSyncStore.setState({
      running: true,
      progress: { entity: "photo", current: 5, total: 10, phase: "seed" },
    });
    const { getByTestId } = await renderWithDb(<SyncStatusScreen />, t.db);
    await waitFor(() => expect(getByTestId("sync-progress-bar")).toBeTruthy());
  });
});

/**
 * The three questions the device run could not answer. Each test below is one
 * of them, rendered.
 */
describe("SyncStatusScreen: work queue", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useSyncStore.setState({ running: false, progress: null, lastError: null });
  });
  afterEach(() => t.close());

  it("says the queue is idle when there is nothing to do", async () => {
    const { getByTestId } = await renderWithDb(<SyncStatusScreen />, t.db);
    fireEvent.press(getByTestId("sync-details-toggle"));
    await waitFor(() => {
      expect(getByTestId("sync-queue-depth").props.children).toBe("Nothing waiting");
    });
  });

  it("names the job in flight and the depth per kind", async () => {
    await enqueueJobs(t.db, [
      { kind: "device_scan", payload: { chunk: 0 } },
      { kind: "upload_asset", payload: { assetId: "a1" } },
      { kind: "upload_asset", payload: { assetId: "a2" } },
    ]);
    await claimNextJob(t.db, 1_000);

    const { getByTestId } = await renderWithDb(<SyncStatusScreen />, t.db);
    fireEvent.press(getByTestId("sync-details-toggle"));
    await waitFor(() => {
      // "which stage is running"
      expect(getByTestId("sync-queue-inflight-device_scan")).toBeTruthy();
      // "how deep is the backlog"
      expect(getByTestId("sync-queue-kind-upload_asset")).toBeTruthy();
    });
  });

  it("names a failure in plain words, folds repeats into one row, and offers a retry", async () => {
    const denied =
      "Call to function 'ExpoMediaLibrary.getPermissionsAsync' has been rejected. Caused by: You have requested the AUDIO permission, but it is not declared in AndroidManifest.";
    for (let i = 0; i < 3; i += 1) {
      await enqueueJob(t.db, { kind: "device_scan", payload: { chunk: i } });
      const job = defined(await claimNextJob(t.db, 1_000));
      await failJob(t.db, { id: job.id, attempts: MAX_JOB_ATTEMPTS }, denied, 1_000);
    }

    const { getByTestId, getAllByTestId, queryByText, getByText, queryByTestId } = await renderWithDb(<SyncStatusScreen />, t.db);
    await waitFor(() => {
      expect(getAllByTestId(/^sync-problem-[a-z_]+-/)).toHaveLength(1);
      expect(getByTestId("sync-problem-device_scan-photoAccess")).toBeTruthy();
      expect(getByText("No photo access")).toBeTruthy();
      expect(getByText("×3")).toBeTruthy();
      expect(queryByText(/AndroidManifest/)).toBeNull();
      expect(getByTestId("sync-open-settings")).toBeTruthy();
      expect(getByTestId("sync-problem-count")).toHaveTextContent("1");
      expect(getByTestId("sync-headline")).toHaveTextContent("Paused · No photo access");
    });
    expect(queryByTestId("sync-queue-retry-button")).toBeNull();
  });

  it("counts each kind of problem once, shows how often it failed, and offers retry when access is not the cause", async () => {
    for (let i = 0; i < 25; i += 1) {
      await enqueueJob(t.db, { kind: "remote_delta", payload: { entity: "photo", page: i } });
      const job = defined(await claimNextJob(t.db, 1_000));
      await failJob(t.db, { id: job.id, attempts: MAX_JOB_ATTEMPTS }, "Network request failed", 1_000);
    }

    const { getByTestId, getByText } = await renderWithDb(<SyncStatusScreen />, t.db);
    await waitFor(() => {
      expect(getByTestId("sync-problem-count")).toHaveTextContent("1");
      expect(getByText("×25")).toBeTruthy();
      expect(getByTestId("sync-headline")).toHaveTextContent("Server not reachable");
      expect(getByTestId("sync-queue-retry-button")).not.toBeDisabled();
    });
  });

  it("renders every pipeline stage against a fixed total", async () => {
    // 2867 in the library, 161 enumerated — the exact numbers from the device
    // run. The old UI showed "0/161"; the denominator here must be 2867.
    await t.db.run(
      sql`INSERT INTO local_album (id, title, asset_count, modified_at, backup_selection)
          VALUES ('__library__', 'All Photos', 2867, 0, 1)`
    );
    for (let i = 0; i < 161; i += 1) (await insertLocalAsset(t.db, { id: `a${i}` }));

    const { getByTestId } = await renderWithDb(<SyncStatusScreen />, t.db);
    fireEvent.press(getByTestId("sync-details-toggle"));
    await waitFor(() => {
      expect(getByTestId("sync-stage-progress-scan").props.children).toBe("161 of 2867");
      // Hashing is its own line with its own denominator, never folded into a
      // single ratio whose bottom half moves as the stage discovers work.
      expect(getByTestId("sync-stage-progress-hash").props.children).toBe("0 of 161");
      expect(getByTestId("sync-stage-progress-upload")).toBeTruthy();
    });
  });
});
