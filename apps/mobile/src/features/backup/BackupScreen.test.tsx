import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";
import { sql } from "drizzle-orm";
import { BackupScreen, SELECTION_SETTLE_MS } from "./BackupScreen";
import { renderWithDb, settleDb } from "@/test/test-utils";
import { createTestDb, insertLocalAlbum, insertLocalAsset, type TestDb } from "@librephotos/local-db/testing";
import {
  enqueueBackups,
  getBackupConfig,
  getMediaDiffState,
  heldUploadCount,
  holdUploadForAccess,
  holdUploadForAlbum,
  setBackupConfig,
} from "@librephotos/local-db";
import { getMediaLocation, setMediaAccess, setMediaLocation } from "@/sync/device/media-store";
import { claimNextJob, enqueueJob, failJob } from "@/sync/jobs/queue";
import { MAX_JOB_ATTEMPTS } from "@/sync/jobs/types";
import { useAuthStore } from "@/stores/auth";
import { useSyncStore } from "@/stores/sync";
import { defined } from "@/test/defined";

const mockRunBackupNow = jest.fn(async () => undefined);
jest.mock("@/sync/run", () => ({ runBackupNow: () => mockRunBackupNow() }));
const mockAskForPhotoAccess = jest.fn(async () => true);
const mockAskForLocationAccess = jest.fn(async () => true);
jest.mock("./photoAccess", () => ({
  askForPhotoAccess: () => mockAskForPhotoAccess(),
  askForLocationAccess: () => mockAskForLocationAccess(),
}));

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

async function selectionOf(t: TestDb, albumId: string): Promise<number> {
  return (await t.db.get<{ s: number }>(sql`SELECT backup_selection AS s FROM local_album WHERE id = ${albumId}`)).s;
}

async function logSelections(t: TestDb): Promise<void> {
  await t.db.run(sql`CREATE TEMP TABLE selection_log (s INTEGER)`);
  await t.db.run(
    sql`CREATE TEMP TRIGGER selection_logged AFTER UPDATE OF backup_selection ON local_album
        BEGIN INSERT INTO selection_log VALUES (NEW.backup_selection); END`
  );
}

async function selectionsSeen(t: TestDb): Promise<number[]> {
  return (await t.db.all<{ s: number }>(sql`SELECT s FROM selection_log`)).map((r) => r.s);
}

async function queueStates(t: TestDb): Promise<string[]> {
  return (await t.db.all<{ state: string }>(sql`SELECT state FROM upload_queue ORDER BY asset_id`)).map((r) => r.state);
}

/** Seed a couple of albums + a queued upload row for the fixture render. */
async function seed(t: TestDb): Promise<void> {
  await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
  await insertLocalAsset(t.db, { id: "a2", hash: "h2" });
  await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
  await insertLocalAlbum(t.db, { id: "screens", backupSelection: 0, assetIds: ["a2"] });
  await t.db.run(
    sql`INSERT INTO upload_queue (asset_id, state, progress, attempts, enqueued_at)
        VALUES ('a1', 'uploading', 0.5, 0, 1000), ('a2', 'done', 1, 0, 1000)`
  );
}

describe("BackupScreen", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useSyncStore.setState({ running: false, progress: null, lastError: null });
    mockRunBackupNow.mockClear();
  });
  afterEach(() => t.close());

  it("renders albums, queue, and status from fixture state", async () => {
    await seed(t);
    await setBackupConfig(t.db, { enabled: true });
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);

    await waitFor(() => {
      expect(getByTestId("backup-title")).toBeTruthy();
      expect(getByTestId("backup-summary")).toBeTruthy();
      // Album rows + their selection label.
      expect(getByTestId("backup-album-cam")).toBeTruthy();
      expect(getByTestId("backup-album-selection-cam")).toBeTruthy();
      // Queue rows for the uploading + done items.
      expect(getByTestId("backup-queue-a1")).toBeTruthy();
      expect(getByTestId("backup-queue-a2")).toBeTruthy();
    });
  });

  it("shows the iOS limited-access note when access is limited", async () => {
    await setMediaAccess(t.db, "limited");
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-limited-note")).toBeTruthy());
  });

  it("says when photos are backed up without their location, and asks for it on a tap", async () => {
    await setMediaAccess(t.db, "all");
    await setMediaLocation(t.db, false);
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-location-note")).toBeTruthy());

    await act(async () => {
      fireEvent.press(getByTestId("backup-location-note"));
    });

    expect(mockAskForLocationAccess).toHaveBeenCalledTimes(1);
    expect(await getMediaLocation(t.db)).toBe(true);
    expect(mockRunBackupNow).toHaveBeenCalled();
  });

  it("keeps the location note when the location is still not allowed", async () => {
    mockAskForLocationAccess.mockResolvedValueOnce(false);
    await setMediaAccess(t.db, "all");
    await setMediaLocation(t.db, false);
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-location-note")).toBeTruthy());

    await act(async () => {
      fireEvent.press(getByTestId("backup-location-note"));
    });

    expect(await getMediaLocation(t.db)).toBe(false);
    expect(getByTestId("backup-location-note")).toBeTruthy();
  });

  it("excludes an album with one tap, without backing it up on the way", async () => {
    await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 0, assetIds: ["a1"] });
    await logSelections(t);
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);

    await waitFor(() => expect(getByTestId("backup-album-cam-choice-2")).toBeTruthy());
    fireEvent.press(getByTestId("backup-album-cam-choice-2"));
    await settleDb();

    await waitFor(async () => expect(await selectionOf(t, "cam")).toBe(2));
    expect(await selectionsSeen(t)).toEqual([2]);
    expect((await getBackupConfig(t.db)).enabled).toBe(false);
  });

  it("leaves backup off and starts nothing while albums are chosen", async () => {
    await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 0, assetIds: ["a1"] });

    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-album-cam-choice-1")).toBeTruthy());
    fireEvent.press(getByTestId("backup-album-cam-choice-1"));
    await settleDb();

    await waitFor(async () => expect(await selectionOf(t, "cam")).toBe(1));
    expect((await getBackupConfig(t.db)).enabled).toBe(false);
    expect(mockRunBackupNow).not.toHaveBeenCalled();
  });

  it("waits until the choices settle before backing up a newly chosen album", async () => {
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 0, assetIds: [] });
    await insertLocalAlbum(t.db, { id: "private", backupSelection: 0, assetIds: [] });
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-album-cam-choice-1")).toBeTruthy());

    fireEvent.press(getByTestId("backup-album-cam-choice-1"));
    await waitFor(async () => expect(await selectionOf(t, "cam")).toBe(1));
    fireEvent.press(getByTestId("backup-album-private-choice-2"));
    await waitFor(async () => expect(await selectionOf(t, "private")).toBe(2));
    expect(mockRunBackupNow).not.toHaveBeenCalled();

    await waitFor(() => expect(mockRunBackupNow).toHaveBeenCalledTimes(1), { timeout: SELECTION_SETTLE_MS + 2_000 });
  }, SELECTION_SETTLE_MS + 10_000);

  it("offers to exclude albums before backing up every album", async () => {
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await insertLocalAlbum(t.db, { id: "__library__", backupSelection: 1, assetIds: [] });
    await insertLocalAlbum(t.db, { id: "private", backupSelection: 0, assetIds: [] });
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-album-private")).toBeTruthy());

    fireEvent(getByTestId("backup-enabled-toggle"), "valueChange", true);
    await settleDb();
    expect(alert).toHaveBeenCalledTimes(1);
    expect((await getBackupConfig(t.db)).enabled).toBe(false);

    const start = (alert.mock.calls[0][2] ?? []).find((b: AlertButton) => b.style !== "cancel");
    act(() => start?.onPress?.());
    await waitFor(async () => expect((await getBackupConfig(t.db)).enabled).toBe(true));
    alert.mockRestore();
  });

  it("asks before backing up every album also while the first scan has listed only the library", async () => {
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await insertLocalAlbum(t.db, { id: "__library__", backupSelection: 1, assetIds: [] });
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-album-__library__")).toBeTruthy());

    fireEvent(getByTestId("backup-enabled-toggle"), "valueChange", true);
    await settleDb();

    expect(alert).toHaveBeenCalledTimes(1);
    expect((await getBackupConfig(t.db)).enabled).toBe(false);
    expect(mockRunBackupNow).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("starts at once when an album is already excluded", async () => {
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await insertLocalAlbum(t.db, { id: "__library__", backupSelection: 1, assetIds: [] });
    await insertLocalAlbum(t.db, { id: "private", backupSelection: 2, assetIds: [] });
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-album-private")).toBeTruthy());

    fireEvent(getByTestId("backup-enabled-toggle"), "valueChange", true);

    await waitFor(async () => expect((await getBackupConfig(t.db)).enabled).toBe(true));
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("checks every backed-up photo again once confirmed", async () => {
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await seed(t);
    await setBackupConfig(t.db, { enabled: true });
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-check-again-button")).toBeTruthy());

    fireEvent.press(getByTestId("backup-check-again-button"));
    const check = (alert.mock.calls[0][2] ?? []).find((b: AlertButton) => b.style !== "cancel");
    act(() => check?.onPress?.());

    await waitFor(async () => expect(await queueStates(t)).toEqual(["uploading"]));
    alert.mockRestore();
  });

  it("explains an idle queue instead of leaving it silent", async () => {
    await setMediaAccess(t.db, "all");
    await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);

    // Backup is off → that, and not "nothing queued", is the explanation.
    await waitFor(() => expect(getByTestId("backup-blocker")).toBeTruthy());
    expect(getByTestId("backup-blocker").props.children).toContain("Backup is off");
  });

  it("shows hashing progress against the album total, not the hashed count", async () => {
    await setMediaAccess(t.db, "all");
    await setBackupConfig(t.db, { enabled: true });
    for (let i = 0; i < 10; i += 1) {
      await insertLocalAsset(t.db, { id: `a${i}`, hash: i < 3 ? `h${i}` : null });
    }
    await insertLocalAlbum(t.db, {
      id: "cam",
      backupSelection: 1,
      assetIds: Array.from({ length: 10 }, (_, i) => `a${i}`),
    });
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);

    await waitFor(() => expect(getByTestId("backup-stage")).toBeTruthy());
    expect(getByTestId("backup-stage").props.children).toContain("3 of 10");
  });

  it("leads with the missing photo access and hides empty cards and a dead Back up now", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-stage")).toHaveTextContent("No photo access"));
    expect(getByTestId("backup-no-access-icon")).toBeTruthy();
    expect(getByTestId("backup-no-albums")).toHaveTextContent("Albums appear after access");
    expect(queryByTestId("backup-queue")).toBeNull();
    expect(queryByTestId("backup-summary")).toBeNull();
    expect(queryByTestId("backup-now-button")).toBeNull();
  });

  it("names the camera-roll scan against the device's real library total", async () => {
    // The device run, exactly: 2867 photos on the phone, 161 enumerated. The
    // headline used to report a hash fraction over a library that had not
    // finished being enumerated, so it read "0/161" and meant nothing.
    await setMediaAccess(t.db, "all");
    await setBackupConfig(t.db, { enabled: true });
    await t.db.run(
      sql`INSERT INTO local_album (id, title, asset_count, modified_at, backup_selection)
          VALUES ('__library__', 'All Photos', 2867, 0, 1)`
    );
    for (let i = 0; i < 161; i += 1) {
      await insertLocalAsset(t.db, { id: `a${i}` });
      await t.db.run(sql`INSERT INTO local_album_asset (album_id, asset_id) VALUES ('__library__', ${`a${i}`})`);
    }
    await enqueueJob(t.db, { kind: "device_scan", payload: { chunk: 0 } });

    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => {
      expect(getByTestId("backup-stage").props.children).toContain("161 of 2867");
      // Each pipeline still gets its own denominator on the detail line.
      expect(getByTestId("backup-stage-detail").props.children).toContain("Found 161 of 2867");
    });
  });

  it("says that a photo waits for the phone to name its album, and Back up now asks again", async () => {
    await setMediaAccess(t.db, "all");
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    await enqueueBackups(t.db);
    await holdUploadForAlbum(t.db, "a1", Date.now());

    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => {
      expect(getByTestId("backup-blocker").props.children).toContain("did not say which album");
    });
    fireEvent.press(getByTestId("backup-now-button"));
    await waitFor(async () => expect(await heldUploadCount(t.db)).toBe(0));
  });

  it("says that a photo waits because the app can no longer read it, not that it failed", async () => {
    await setMediaAccess(t.db, "limited");
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    await enqueueBackups(t.db);
    await holdUploadForAccess(t.db, "a1", Date.now());

    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => {
      expect(getByTestId("backup-blocker").props.children).toContain("can no longer read");
    });
    expect(getByTestId("backup-summary").props.children).toContain("0 failed");
  });

  it("stops saying that a photo waits once its album is no longer excluded", async () => {
    await setMediaAccess(t.db, "all");
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    await insertLocalAlbum(t.db, { id: "private", backupSelection: 2, assetIds: [] });
    await enqueueBackups(t.db);
    await holdUploadForAlbum(t.db, "a1", Date.now());
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-album-private")).toBeTruthy());

    fireEvent.press(getByTestId("backup-album-private-choice-0"));

    await waitFor(async () => expect(await heldUploadCount(t.db)).toBe(0));
  });

  it("compares the photo library again on Back up now, so a photo moved to another album is noticed", async () => {
    await setMediaAccess(t.db, "all");
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: [] });
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(async () => expect((await getMediaDiffState(t.db)).requests).toBe(1));

    fireEvent.press(getByTestId("backup-now-button"));

    await waitFor(async () => expect((await getMediaDiffState(t.db)).requests).toBe(2));
  });

  it("offers to allow photo access when there is none, then backs up", async () => {
    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-stage")).toHaveTextContent("No photo access"));
    fireEvent.press(getByTestId("backup-allow-access"));
    await waitFor(() => expect(mockAskForPhotoAccess).toHaveBeenCalled());
    await waitFor(() => expect(mockRunBackupNow).toHaveBeenCalled());
  });

  it("names a stage the queue gave up on in plain words, and keeps the error a tap away", async () => {
    await setMediaAccess(t.db, "all");
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    await enqueueJob(t.db, { kind: "hash_batch" });
    const job = defined(await claimNextJob(t.db, 1_000));
    await failJob(t.db, { id: job.id, attempts: MAX_JOB_ATTEMPTS }, "media library denied", 1_000);

    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => {
      expect(getByTestId("backup-blocker")).toHaveTextContent("Backup stopped: No photo access");
      // A dead stage must offer the same way out as a failed upload.
      expect(getByTestId("backup-retry-button")).toBeTruthy();
    });
  });
  it("says how many photos are in iCloud rather than stalling silently", async () => {
    // The state a phone on "Optimise iPhone Storage" spends most of its time
    // in: hashing has done everything it can without downloading, and the rest
    // is simply not on the device. That has to be a sentence, not a stuck bar.
    await setMediaAccess(t.db, "all");
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "here", hash: "h1" });
    await insertLocalAsset(t.db, { id: "cloud", hash: null, hashState: "icloud" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["here", "cloud"] });

    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => {
      expect(getByTestId("backup-icloud").props.children).toContain("iCloud");
      expect(getByTestId("backup-stage").props.children).toContain("iCloud");
    });
  });

  describe("uploads the server is still processing (#2740)", () => {
    async function seedUploaded(states: Record<string, string>): Promise<void> {
      await setMediaAccess(t.db, "all");
      await setBackupConfig(t.db, { enabled: true });
      const ids = Object.keys(states);
      for (const id of ids) {
        await insertLocalAsset(t.db, { id, hash: `h-${id}` });
        await t.db.run(
          sql`INSERT INTO upload_queue (asset_id, state, progress, attempts, enqueued_at)
              VALUES (${id}, ${states[id]}, 0.5, 0, 1)`
        );
      }
      await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ids });
    }

    it("counts them on a line of their own and labels their queue rows", async () => {
      await seedUploaded({ done1: "done", busy: "uploading" });
      const { getByTestId, getByText } = await renderWithDb(<BackupScreen />, t.db);
      await waitFor(() => {
        expect(getByTestId("backup-processing").props.children).toBe("1 processing on the server");
        expect(getByText("Processing on server")).toBeTruthy();
      });
    });

    it("never calls the library up to date while the server still works", async () => {
      await seedUploaded({ done1: "done", done2: "skipped_exists" });
      const { getByTestId, queryByText } = await renderWithDb(<BackupScreen />, t.db);
      await waitFor(() => {
        expect(getByTestId("backup-stage").props.children).toBe(
          "2 uploaded, 2 still processing on the server"
        );
        expect(getByTestId("backup-processing").props.children).toContain("They show up in your timeline");
      });
      expect(queryByText(/nothing new to upload/)).toBeNull();
    });

    it("says nothing about the server when it has finished", async () => {
      await seedUploaded({ busy: "pending" });
      const { getByTestId, queryByTestId } = await renderWithDb(<BackupScreen />, t.db);
      await waitFor(() => expect(getByTestId("backup-stage")).toBeTruthy());
      expect(queryByTestId("backup-processing")).toBeNull();
    });
  });

  it("keeps quiet about iCloud when every photo is on the device", async () => {
    await setMediaAccess(t.db, "all");
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "here", hash: "h1" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["here"] });

    const { queryByTestId, getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-title")).toBeTruthy());
    expect(queryByTestId("backup-icloud")).toBeNull();
  });

  it("un-parks iCloud-deferred assets when the user retries", async () => {
    await setMediaAccess(t.db, "all");
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "cloud", hash: null, hashState: "icloud" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["cloud"] });
    await t.db.run(
      sql`INSERT INTO upload_queue (asset_id, state, progress, attempts, enqueued_at)
          VALUES ('cloud', 'failed', 0, 1, 1000)`
    );

    const { getByTestId } = await renderWithDb(<BackupScreen />, t.db);
    await waitFor(() => expect(getByTestId("backup-retry-button")).toBeTruthy());
    fireEvent.press(getByTestId("backup-retry-button"));
    await settleDb();

    // Retry is also how a user says "I turned Optimise iPhone Storage off".
    const row = await t.db.get<{ hash_state: string | null; }>(sql`SELECT hash_state FROM local_asset WHERE id = 'cloud'`);
    expect(row.hash_state).toBeNull();
  });
});
