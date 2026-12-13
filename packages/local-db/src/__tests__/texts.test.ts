import { classifyDocuments } from "../queries/documents";
import { addFolderRoot, localAssetByUri, localTimelinePage, renameLocalPaths, upsertWalkedFiles, type WalkedFile } from "../queries/library";
import { setLocalHidden } from "../queries/local-flags";
import { revertLocalPhotoEdits, saveLocalPhotoEdit } from "../queries/local-photo-edits";
import { searchLocalAssets, type LocalSearchOptions } from "../queries/local-search";
import { applyEmbeddings, clearEmbeddings, countPendingEmbeddings, pendingEmbeddings } from "../queries/smart";
import {
  adoptTextVersion,
  applyTexts,
  clearTexts,
  countPendingTexts,
  localAssetTextBlocks,
  pendingTexts,
  retryTexts,
  type PendingText,
  type TextBlock,
  type TextResult,
} from "../queries/texts";
import { createTestDb, type TestDb } from "../testing";

const ROOT = "C:\\Pictures";
const root = { id: "root-1", path: ROOT };
const MODEL = "ppocrv6_small";
const RECEIPT = "HARBOUR CAFE\nFlat white\nCarrot cake\nTOTAL €16.20\nThank you and see you soon";

const file = (name: string, day: number, kind: WalkedFile["kind"] = "image"): WalkedFile => ({
  path: `${ROOT}\\${name}`,
  folder: ROOT,
  name,
  size: 1000,
  mtimeMs: Date.UTC(2023, 0, day),
  kind,
});

const till = file("a.jpg", 1);
const sign = file("b.jpg", 2);
const beach = file("c.jpg", 3);
const clip = file("d.mp4", 4, "video");

const TEXT: Record<string, { text: string; textArea: number }> = {
  "a.jpg": { text: RECEIPT, textArea: 0.3 },
  "b.jpg": { text: "Exit to Müllerstraße", textArea: 0.02 },
};

const corners: TextBlock["box"] = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.9, 0.2],
  [0.1, 0.2],
];

const read = (rows: readonly PendingText[], over: Partial<TextResult> = {}): TextResult[] =>
  rows.map((r) => {
    const known = TEXT[r.uri.split("\\").pop() ?? ""];
    const blocks = known ? known.text.split("\n").map((text) => ({ text, box: corners })) : [];
    return {
      id: r.id,
      sizeBytes: r.size_bytes,
      modifiedAt: r.modified_at,
      outcome: "done",
      found: { text: known?.text ?? "", textArea: known?.textArea ?? 0, blocks },
      ...over,
    };
  });

describe("text found in local pictures", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...root, title: "Pictures", backup: false });
    await upsertWalkedFiles(t.db, root, [till, sign, beach, clip]);
  });
  afterEach(() => t.close());

  const run = async () => {
    await adoptTextVersion(t.db, MODEL);
    for (;;) {
      const rows = await pendingTexts(t.db, 2);
      if (rows.length === 0) break;
      await applyTexts(t.db, read(rows));
    }
    while ((await classifyDocuments(t.db)) > 0);
  };
  const id = async (f: WalkedFile) => (await localAssetByUri(t.db, f.path))?.id ?? "";
  const found = async (q: string, opts: LocalSearchOptions = { texts: true }) => (await searchLocalAssets(t.db, q, opts)).map((r) => r.name);
  const documents = async () => (await localTimelinePage(t.db, { view: "documents", limit: 10 })).rows.map((r) => r.name);
  const count = (table: string) => t.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();

  it("reads every picture once, newest first, and no video", async () => {
    expect((await pendingTexts(t.db, 10)).map((r) => r.uri)).toEqual([beach.path, sign.path, till.path]);
    await run();
    expect(await countPendingTexts(t.db)).toBe(0);
    expect(count("local_asset_text")).toEqual({ n: 2 });
    expect((await localAssetTextBlocks(t.db, sign.path, sign.mtimeMs)).map((b) => b.text)).toEqual(["Exit to Müllerstraße"]);
    expect(await localAssetTextBlocks(t.db, beach.path, beach.mtimeMs)).toEqual([]);
  });

  it("finds a picture by a whole word in it, with the server's word endings", async () => {
    await run();
    expect(await found("cake")).toEqual(["a.jpg"]);
    expect(await found("cak")).toEqual(["a.jpg"]);
    expect(await found("ca")).toEqual([]);
    expect(await found("carrot soon")).toEqual(["a.jpg"]);
    expect(await found("carrot exit")).toEqual([]);
    expect(await found("MÜLLERSTRASSE")).toEqual([]);
    expect(await found("müllerstraße")).toEqual(["b.jpg"]);
    expect(await found("exit", {})).toEqual([]);
    expect(await found("16")).toEqual(["a.jpg"]);
  });

  it("finds words of the name, a thing and the picture together, and keeps to the filters", async () => {
    await run();
    const rows = await pendingEmbeddings(t.db, "m", 10);
    await applyEmbeddings(
      t.db,
      "m",
      rows.map((r) => ({
        id: r.id,
        sizeBytes: r.size_bytes,
        modifiedAt: r.modified_at,
        outcome: "done",
        embedding: new Uint8Array(1024),
        things: r.uri === sign.path ? ["door"] : [],
      }))
    );
    const both = { texts: true, things: true };
    expect(await found("door exit", both)).toEqual(["b.jpg"]);
    expect(await found("b exit door", both)).toEqual(["b.jpg"]);
    expect(await found("door", { ...both, order: "relevance" })).toEqual(["b.jpg"]);
    expect(await found("exit", { ...both, order: "relevance" })).toEqual(["b.jpg"]);
    expect(await found("exit", { ...both, filter: { thing: "door" } })).toEqual(["b.jpg"]);
    expect(await found("exit", { ...both, filter: { hasLocation: true } })).toEqual([]);
    const area = { south: 47, west: 10, north: 49, east: 13 };
    expect(await found("exit", { ...both, filter: { area } })).toEqual([]);
    t.sqlite.prepare("UPDATE local_asset SET latitude = 48, longitude = 11 WHERE uri = ?").run(sign.path);
    expect(await found("exit", { ...both, filter: { area } })).toEqual(["b.jpg"]);
  });

  it("stores nothing for a file that changed or left while it was read", async () => {
    const rows = await pendingTexts(t.db, 10);
    await upsertWalkedFiles(t.db, root, [{ ...till, size: 2000 }]);
    t.sqlite.prepare("DELETE FROM local_album_asset WHERE asset_id = ?").run(await id(sign));
    await applyTexts(t.db, read(rows));
    expect(count("local_asset_text")).toEqual({ n: 0 });
    expect((await pendingTexts(t.db, 10)).map((r) => r.uri)).toEqual([till.path]);
  });

  it("does not show the text of an older version of a file", async () => {
    await run();
    const turned = Date.UTC(2024, 0, 1);
    expect(await localAssetTextBlocks(t.db, till.path, turned)).toEqual([]);
    await upsertWalkedFiles(t.db, root, [{ ...till, mtimeMs: turned }]);
    expect(await countPendingTexts(t.db)).toBe(1);
    expect(await localAssetTextBlocks(t.db, till.path, till.mtimeMs)).toEqual([]);
    expect(await localAssetTextBlocks(t.db, till.path, turned)).toEqual([]);
    expect(await found("cake")).toEqual([]);
    const rows = await pendingTexts(t.db, 10);
    await applyTexts(t.db, read(rows, { found: { text: "", blocks: [], textArea: 0 } }));
    expect(count("local_text_fts")).toEqual({ n: 1 });
  });

  it("keeps the text of the original file while the photo is edited, and shows the edited picture", async () => {
    await run();
    const recipe = '{"version":1,"light":{"exposure":1}}';
    const edit = JSON.stringify([recipe, 800, 600]);
    const shown = async () => ({
      pending: await countPendingTexts(t.db),
      due: t.sqlite.prepare("SELECT COUNT(*) AS n FROM local_asset_smart WHERE document_due > 0").get(),
      found: (await searchLocalAssets(t.db, "cake", { texts: true })).map((r) => r.edit),
      documents: (await localTimelinePage(t.db, { view: "documents", limit: 10 })).rows.map((r) => r.edit),
    });
    for (const baseVersion of [0, 1]) {
      await saveLocalPhotoEdit(t.db, {
        uri: till.path,
        file: { sizeBytes: till.size, modifiedAt: till.mtimeMs },
        md5: null,
        baseVersion,
        recipe,
        history: "[]",
        historyCursor: -1,
        width: 800,
        height: 600,
      });
      expect(await shown()).toEqual({ pending: 0, due: { n: 0 }, found: [edit], documents: [edit] });
    }
    await revertLocalPhotoEdits(t.db, till.path);
    expect(await shown()).toEqual({ pending: 0, due: { n: 0 }, found: [null], documents: [null] });
  });

  it("carries the text along when a file is renamed in case only, also over a row with that name", async () => {
    await run();
    const upper = { ...till, path: `${ROOT}\\A.JPG`, name: "A.JPG" };
    await renameLocalPaths(t.db, root, [{ from: till.path, to: upper.path, dir: false }]);
    expect(await found("cake")).toEqual(["A.JPG"]);
    expect(await documents()).toEqual(["A.JPG"]);
    await upsertWalkedFiles(t.db, root, [till]);
    await renameLocalPaths(t.db, root, [{ from: upper.path, to: till.path, dir: false }]);
    expect(await localAssetTextBlocks(t.db, till.path, till.mtimeMs)).toHaveLength(5);
    expect(await localAssetTextBlocks(t.db, upper.path, till.mtimeMs)).toEqual([]);
    expect(await countPendingTexts(t.db)).toBe(0);
    expect(count("local_asset_text")).toEqual({ n: 2 });
  });

  it("looks again at a file it could not read, in its own folder, and never again at a broken one", async () => {
    const rows = await pendingTexts(t.db, 10);
    const away = await id(till);
    await applyTexts(t.db, [
      ...read(rows.filter((r) => r.id === away), { outcome: "retry", found: null }),
      ...read(rows.filter((r) => r.id !== away), { outcome: "failed", found: null }),
    ]);
    expect(await countPendingTexts(t.db)).toBe(0);
    expect(await retryTexts(t.db, "another")).toBe(0);
    expect(await retryTexts(t.db, root.id)).toBe(1);
    expect((await pendingTexts(t.db, 10)).map((r) => r.uri)).toEqual([till.path]);
  });

  it("starts over for another model, and leaves smart search alone", async () => {
    await run();
    await adoptTextVersion(t.db, MODEL);
    expect(await countPendingTexts(t.db)).toBe(0);
    await adoptTextVersion(t.db, "ppocrv7");
    expect(await countPendingTexts(t.db)).toBe(3);
    expect(await countPendingEmbeddings(t.db)).toBe(4);
  });

  it("skips hidden pictures until they are shown again", async () => {
    await setLocalHidden(t.db, [await id(till)], true);
    await run();
    expect(await countPendingTexts(t.db)).toBe(0);
    await setLocalHidden(t.db, [await id(till)], false);
    expect(await countPendingTexts(t.db)).toBe(1);
  });

  it("lists receipts under documents, and things alone are enough", async () => {
    await run();
    expect(await documents()).toEqual(["a.jpg"]);
    const rows = await pendingEmbeddings(t.db, "m", 10);
    await applyEmbeddings(
      t.db,
      "m",
      rows.map((r) => ({
        id: r.id,
        sizeBytes: r.size_bytes,
        modifiedAt: r.modified_at,
        outcome: "done",
        embedding: new Uint8Array(1024),
        things: r.uri === beach.path ? ["book page"] : [],
      }))
    );
    expect(await classifyDocuments(t.db)).toBe(4);
    expect(await documents()).toEqual(["c.jpg", "a.jpg"]);
    await clearTexts(t.db);
    await classifyDocuments(t.db);
    expect(await documents()).toEqual(["c.jpg"]);
    await clearEmbeddings(t.db);
    await classifyDocuments(t.db);
    expect(await documents()).toEqual([]);
  });

  it("does not take the text of an older version of a file for a document", async () => {
    await run();
    expect(await documents()).toEqual(["a.jpg"]);
    await upsertWalkedFiles(t.db, root, [{ ...till, size: 2000 }]);
    t.sqlite.prepare("UPDATE local_asset_smart SET document_due = 1 WHERE asset_id = ?").run(await id(till));
    expect(await classifyDocuments(t.db)).toBe(1);
    expect(await documents()).toEqual([]);
  });

  it("classifies again when the text changed between reading and writing the verdict", async () => {
    await applyTexts(t.db, read(await pendingTexts(t.db, 10)));
    const all = t.db.all.bind(t.db);
    const due = all<{ id: string }>;
    expect(await due("SELECT asset_id AS id FROM local_asset_smart WHERE document_due > 0")).toHaveLength(3);
    const batch = t.db.batch.bind(t.db);
    t.db.batch = async (statements) => {
      t.db.batch = batch;
      t.sqlite.prepare("UPDATE local_asset_smart SET document_due = document_due + 1 WHERE asset_id = ?").run(await id(till));
      return await batch(statements);
    };
    await classifyDocuments(t.db);
    expect(await documents()).toEqual([]);
    expect(await classifyDocuments(t.db)).toBe(1);
    expect(await documents()).toEqual(["a.jpg"]);
  });

  it("does not store a verdict it read before the text was deleted", async () => {
    await applyTexts(t.db, read(await pendingTexts(t.db, 10)));
    const batch = t.db.batch.bind(t.db);
    t.db.batch = async (statements) => {
      t.db.batch = batch;
      await clearTexts(t.db);
      return await batch(statements);
    };
    await classifyDocuments(t.db);
    while ((await classifyDocuments(t.db)) > 0);
    expect(await documents()).toEqual([]);
  });

  it("forgets the text when a file leaves or the feature is deleted", async () => {
    await run();
    const schema = () => t.sqlite.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY type, name").all();
    const before = schema();
    t.sqlite.prepare("DELETE FROM local_album_asset WHERE asset_id = ?").run(await id(till));
    expect(count("local_asset_text")).toEqual({ n: 1 });
    expect(await documents()).toEqual([]);
    await clearTexts(t.db);
    expect(schema()).toEqual(before);
    expect(count("local_asset_text")).toEqual({ n: 0 });
    expect(count("local_text_fts")).toEqual({ n: 0 });
    expect(await countPendingTexts(t.db)).toBe(2);
    await run();
    expect(await found("exit")).toEqual(["b.jpg"]);
  });
});
