import { deleteMetaWithoutAsset, getMetaEntry, setMeta } from "../queries/app-meta";
import { upsertLooseFile } from "../queries/library";
import { createTestDb, type TestDb } from "../testing";

describe("app meta", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("tells when a value was last written", async () => {
    expect(await getMetaEntry(t.db, "k")).toBeNull();
    await setMeta(t.db, "k", "a", 5);
    await setMeta(t.db, "k", "b", 9);
    expect(await getMetaEntry(t.db, "k")).toEqual({ value: "b", updatedAt: 9 });
  });

  it("drops per-asset values whose asset is gone", async () => {
    const id = await upsertLooseFile(t.db, { path: "/p/a.jpg", folder: "/p", name: "a.jpg", size: 1, mtimeMs: 1, kind: "image" });
    await setMeta(t.db, `m:${id}`, "kept");
    await setMeta(t.db, "m:/p/gone.jpg", "dropped");
    await setMeta(t.db, "other", "kept");
    expect(await deleteMetaWithoutAsset(t.db, "m:")).toBe(1);
    expect(await getMetaEntry(t.db, "m:/p/gone.jpg")).toBeNull();
    expect((await getMetaEntry(t.db, `m:${id}`))?.value).toBe("kept");
    expect((await getMetaEntry(t.db, "other"))?.value).toBe("kept");
  });
});
