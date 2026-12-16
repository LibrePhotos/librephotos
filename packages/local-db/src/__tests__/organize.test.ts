import { sql } from "drizzle-orm";
import {
  addFolderRoot,
  applyFileMetadata,
  libraryProgress,
  localAssetByUri,
  localTimelinePage,
  upsertWalkedFiles,
  type FileMetadata,
  type WalkedFile,
} from "../queries/library";
import { fillServerHashes, markFingerprintUnreadable, pendingFingerprints, retryFingerprints, setFingerprints } from "../queries/fingerprints";
import { stackCandidates, stackMembersOf, storedStackLayout, formatGroupOf, writeStackLayout, type StackLayout } from "../queries/stacks";
import { dismissDuplicateGroup, dismissedDuplicateGroups, duplicateCandidates, duplicateCopiesOf, undismissDuplicateGroups } from "../queries/duplicates";
import { setLocalHidden, trashLocalAssets } from "../queries/local-flags";
import { createTestDb, type TestDb } from "../testing";

const ROOT = "C:\\Pictures";
const root = { id: "root-1", path: ROOT };
const MTIME = Date.UTC(2023, 2, 15, 10);

function file(name: string, over: Partial<WalkedFile> = {}): WalkedFile {
  return { path: `${ROOT}\\${name}`, folder: ROOT, name, size: 1000, mtimeMs: MTIME, kind: "image", ...over };
}
const p = (name: string) => file(name).path;

function meta(path: string, over: Partial<FileMetadata> = {}): FileMetadata {
  return { path, format: "JPEG", width: 4000, height: 3000, takenAt: "2019-08-01T12:00:00", takenMs: 0, camera: null, lens: null, lat: null, lon: null, ...over };
}

const prints = (t: TestDb, path: string) =>
  t.db.get<{ md5: string | null; phash: string | null; phash_state: string | null; hash: string | null }>(
    sql`SELECT md5, phash, phash_state, hash FROM local_asset WHERE uri = ${path}`
  );

const EMPTY: StackLayout = { variants: [], stacks: [] };

describe("fingerprints without a server", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { id: "root-1", path: ROOT, title: "Pictures" }, 5);
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("b.mp4", { kind: "video" })]);
  });
  afterEach(() => t.close());

  it("asks for an MD5 of every file and a pHash of pictures only", async () => {
    const pending = await pendingFingerprints(t.db, 10);
    expect(pending.map((r) => [r.uri, r.needs_md5, r.needs_phash]).sort()).toEqual([
      [p("a.jpg"), 1, 1],
      [p("b.mp4"), 1, 0],
    ]);
    expect((await libraryProgress(t.db)).pendingHashes).toBe(2);
  });

  it("stores the MD5 without a signed-in user and leaves the server hash alone", async () => {
    await setFingerprints(t.db, [{ path: p("a.jpg"), md5: "m", phash: "00000000000000ff" }, { path: p("b.mp4"), md5: "v" }]);
    expect(await prints(t, p("a.jpg"))).toEqual({ md5: "m", phash: "00000000000000ff", phash_state: null, hash: null });
    expect(await pendingFingerprints(t.db, 10)).toEqual([]);
    expect(await fillServerHashes(t.db, 7)).toBe(2);
    expect((await localAssetByUri(t.db, p("a.jpg")))?.hash).toBe("m7");
    expect(await fillServerHashes(t.db, 7)).toBe(0);
    expect(await fillServerHashes(t.db, 8, [p("a.jpg")])).toBe(1);
    expect((await localAssetByUri(t.db, p("b.mp4")))?.hash).toBe("v7");
  });

  it("drops a result read from an older version of the file", async () => {
    const claimed = new Map((await pendingFingerprints(t.db, 10)).map((r) => [r.uri, { size_bytes: r.size_bytes, modified_at: r.modified_at, sidecar_modified_at: null }]));
    await upsertWalkedFiles(t.db, root, [file("a.jpg", { size: 5 })]);
    await setFingerprints(t.db, [{ path: p("a.jpg"), md5: "old", phash: "0000000000000000" }], 1, claimed);
    expect(await prints(t, p("a.jpg"))).toMatchObject({ md5: null, phash: null });
  });

  it("forgets the fingerprints of a changed file", async () => {
    await setFingerprints(t.db, [{ path: p("a.jpg"), md5: "m", phash: "0000000000000000" }]);
    await upsertWalkedFiles(t.db, root, [file("a.jpg", { size: 5 })]);
    expect(await prints(t, p("a.jpg"))).toMatchObject({ md5: null, phash: null, phash_state: null });
  });

  it("stops asking for a pHash that cannot be made or a file that cannot be read", async () => {
    await setFingerprints(t.db, [{ path: p("a.jpg"), md5: "m", phashFailed: true }]);
    await markFingerprintUnreadable(t.db, [p("b.mp4")]);
    expect(await pendingFingerprints(t.db, 10)).toEqual([]);
    expect(await prints(t, p("a.jpg"))).toMatchObject({ md5: "m", phash: null, phash_state: "failed" });
  });

  it("asks for MD5s before pHashes, newest first", async () => {
    await upsertWalkedFiles(t.db, root, [file("new.jpg", { mtimeMs: MTIME + 1 })]);
    await setFingerprints(t.db, [{ path: p("new.jpg"), md5: "n" }]);
    expect((await pendingFingerprints(t.db, 10)).map((r) => r.uri)).toEqual([p("a.jpg"), p("b.mp4"), p("new.jpg")]);
  });

  it("keeps a pHash when the MD5 could not be read, and tries a locked file again on the next start", async () => {
    await setFingerprints(t.db, [
      { path: p("a.jpg"), md5Failed: true, phash: "00000000000000ff" },
      { path: p("b.mp4"), md5: "v" },
    ]);
    expect(await prints(t, p("a.jpg"))).toMatchObject({ md5: null, phash: "00000000000000ff" });
    expect(await pendingFingerprints(t.db, 10)).toEqual([]);
    await upsertWalkedFiles(t.db, root, [file("c.jpg")]);
    await upsertWalkedFiles(t.db, root, [file("d.jpg")]);
    await setFingerprints(t.db, [
      { path: p("c.jpg"), md5: "c", phashRetry: true },
      { path: p("d.jpg"), md5Retry: true, phashRetry: true },
    ]);
    expect(await pendingFingerprints(t.db, 10)).toEqual([]);
    await retryFingerprints(t.db);
    expect((await pendingFingerprints(t.db, 10)).map((r) => [r.uri, r.needs_md5, r.needs_phash])).toEqual([
      [p("d.jpg"), 1, 1],
      [p("c.jpg"), 0, 1],
    ]);
  });
});

describe("stacks and file variants", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { id: "root-1", path: ROOT, title: "Pictures" }, 5);
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("a.cr3", { kind: "raw" }), file("b.jpg"), file("c.jpg")]);
  });
  afterEach(() => t.close());

  const layout: StackLayout = {
    variants: [{ assetId: p("a.cr3"), mainId: p("a.jpg") }],
    stacks: [{ id: `burst:${p("a.jpg")}`, kind: "burst", primaryId: p("b.jpg"), members: [p("a.jpg"), p("b.jpg"), p("c.jpg")] }],
  };

  it("reads the burst tags it was given", async () => {
    await applyFileMetadata(t.db, [meta(p("a.jpg"), { subsec: "25", serial: " 42 ", imageNumber: 3, burstMode: 1, continuousDrive: 8, sequenceNumber: 2 })]);
    const row = (await stackCandidates(t.db)).find((r) => r.uri === p("a.jpg"));
    expect(row).toMatchObject({ subsec: "25", serial_number: "42", image_number: 3, burst_mode: 1, continuous_drive: 8, sequence_number: 2 });
  });

  it("writes a layout, shows one tile per stack and pair, and writes nothing when it did not change", async () => {
    expect(await writeStackLayout(t.db, EMPTY, layout)).toBeGreaterThan(0);
    expect(await storedStackLayout(t.db)).toEqual(layout);
    const rows = (await localTimelinePage(t.db, { limit: 10 })).rows;
    expect(rows.map((r) => r.name)).toEqual(["b.jpg"]);
    expect(rows[0]).toMatchObject({ stack_id: `burst:${p("a.jpg")}`, stack_count: 3 });
    expect((await stackMembersOf(t.db, p("c.jpg"))).map((r) => r.name)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect((await formatGroupOf(t.db, p("a.cr3"))).map((r) => r.name)).toEqual(["a.jpg", "a.cr3"]);
    expect(await writeStackLayout(t.db, await storedStackLayout(t.db), layout)).toBe(0);
  });

  it("moves a member to its new stack and drops a gone stack", async () => {
    await writeStackLayout(t.db, EMPTY, layout);
    const next: StackLayout = { variants: [], stacks: [{ id: `burst:${p("b.jpg")}`, kind: "burst", primaryId: p("c.jpg"), members: [p("b.jpg"), p("c.jpg")] }] };
    await writeStackLayout(t.db, await storedStackLayout(t.db), next);
    expect(await storedStackLayout(t.db)).toEqual(next);
    const names = (await localTimelinePage(t.db, { limit: 10 })).rows.map((r) => r.name).sort();
    expect(names).toEqual(["a.cr3", "a.jpg", "c.jpg"]);
  });

  it("hides a RAW file or a frame only where its picture or cover shows too", async () => {
    await writeStackLayout(t.db, EMPTY, layout);
    const view = async (v: "favorites" | "undated" | "nolocation") =>
      (await localTimelinePage(t.db, { view: v, limit: 10 })).rows.map((r) => r.name).sort();
    await t.db.run(sql`UPDATE local_asset SET rating = 5 WHERE uri = ${p("a.cr3")}`);
    expect(await view("favorites")).toEqual(["a.cr3"]);
    await t.db.run(sql`UPDATE local_asset SET rating = 5 WHERE uri = ${p("a.jpg")}`);
    expect(await view("favorites")).toEqual(["a.jpg"]);
    await t.db.run(sql`UPDATE local_asset SET meta_state = 'done', taken_at = '2020-01-01T12:00:00', latitude = 1, longitude = 2 WHERE uri = ${p("b.jpg")}`);
    await t.db.run(sql`UPDATE local_asset SET meta_state = 'done', taken_at = NULL WHERE uri IN (${p("a.jpg")}, ${p("c.jpg")})`);
    expect(await view("undated")).toEqual(["a.jpg", "c.jpg"]);
    expect(await view("nolocation")).toEqual(["a.jpg", "c.jpg"]);
  });

  it("leaves hidden and trashed photos out of stacks and pairs", async () => {
    await writeStackLayout(t.db, EMPTY, layout);
    await setLocalHidden(t.db, [p("a.jpg")], true);
    await trashLocalAssets(t.db, [p("c.jpg")], 1);
    expect((await stackCandidates(t.db)).map((r) => r.uri).sort()).toEqual([p("a.cr3"), p("b.jpg")]);
    expect((await stackMembersOf(t.db, p("b.jpg"))).map((r) => r.name)).toEqual(["b.jpg"]);
    expect((await formatGroupOf(t.db, p("a.cr3"))).map((r) => r.name)).toEqual(["a.cr3"]);
  });
});

describe("duplicates", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { id: "root-1", path: ROOT, title: "Pictures" }, 5);
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("copy.jpg"), file("a.cr3", { kind: "raw" }), file("none.jpg")]);
    await setFingerprints(t.db, [
      { path: p("a.jpg"), md5: "m", phash: "0000000000000000" },
      { path: p("copy.jpg"), md5: "m", phash: "0000000000000000" },
      { path: p("a.cr3"), md5: "r", phash: "0000000000000001" },
    ]);
    await writeStackLayout(t.db, EMPTY, { variants: [{ assetId: p("a.cr3"), mainId: p("a.jpg") }], stacks: [] });
  });
  afterEach(() => t.close());

  it("offers fingerprinted main files only", async () => {
    expect((await duplicateCandidates(t.db)).map((r) => r.name).sort()).toEqual(["a.jpg", "copy.jpg"]);
    expect((await duplicateCopiesOf(t.db, p("a.jpg"))).map((r) => r.name)).toEqual(["copy.jpg"]);
  });

  it("leaves hidden and trashed photos out of the groups", async () => {
    await upsertWalkedFiles(t.db, root, [file("third.jpg")]);
    await setFingerprints(t.db, [{ path: p("third.jpg"), md5: "m", phash: "0000000000000000" }]);
    await setLocalHidden(t.db, [p("copy.jpg")], true);
    await trashLocalAssets(t.db, [p("third.jpg")], 1);
    expect((await duplicateCandidates(t.db)).map((r) => r.name)).toEqual(["a.jpg"]);
    expect(await duplicateCopiesOf(t.db, p("a.jpg"))).toEqual([]);
  });

  it("remembers a group marked as not duplicates", async () => {
    await dismissDuplicateGroup(t.db, ["exact_copy|s|a", "exact_copy|s|b"], 1);
    await dismissDuplicateGroup(t.db, ["exact_copy|s|a"], 2);
    expect([...(await dismissedDuplicateGroups(t.db))].sort()).toEqual(["exact_copy|s|a", "exact_copy|s|b"]);
    await undismissDuplicateGroups(t.db, ["exact_copy|s|a", "exact_copy|s|b"]);
    expect((await dismissedDuplicateGroups(t.db)).size).toBe(0);
    expect(await t.db.get(sql`SELECT COUNT(*) AS n FROM local_duplicate_dismissal`)).toEqual({ n: 0 });
  });
});
