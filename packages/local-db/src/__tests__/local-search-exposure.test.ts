import { addFolderRoot, applyFileMetadata, upsertWalkedFiles, type FileMetadata, type WalkedFile } from "../queries/library";
import { hasLocalSearchFilter, localMetadataValues, normalizeExtension, searchLocalAssets, type LocalSearchFilter } from "../queries/local-search";
import { createTestDb, type TestDb } from "../testing";

const ROOT = "C:\\Users\\me\\Pictures";
const root = { id: "root-1", path: ROOT };

function file(name: string, over: Partial<WalkedFile> = {}): WalkedFile {
  const dir = `${ROOT}\\Trip`;
  return { path: `${dir}\\${name}`, folder: dir, name, size: 1000, mtimeMs: Date.UTC(2023, 0, 1), kind: "image", ...over };
}

function meta(f: WalkedFile, day: string, over: Partial<FileMetadata> = {}): FileMetadata {
  return {
    path: f.path,
    format: "JPEG",
    width: 4000,
    height: 3000,
    takenAt: `${day}T12:00:00`,
    takenMs: Date.parse(`${day}T12:00:00Z`),
    camera: null,
    cameraMake: null,
    cameraModel: null,
    lens: null,
    lat: null,
    lon: null,
    ...over,
  };
}

const fuji = file("fuji.jpg");
const canon = file("canon.CR3", { kind: "raw" });
const phone = file("phone.heic");
const bare = file("bare.jpg");
const clip = file("clip.mp4", { kind: "video" });

describe("local search: camera, lens, exposure, location and extension filters", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...root, title: "Pictures", backup: false });
    await upsertWalkedFiles(t.db, root, [fuji, canon, phone, bare, clip]);
    await applyFileMetadata(t.db, [
      meta(fuji, "2023-05-01", {
        camera: "FUJIFILM X-T5",
        cameraMake: "FUJIFILM",
        cameraModel: "X-T5",
        lens: "XF23mmF1.4 R LM WR",
        iso: 3200,
        aperture: 1.4,
        focalLength: 23,
        focalLength35mm: 35,
        shutterSeconds: 0.01666666667,
        lat: 52.5,
        lon: 13.4,
      }),
      meta(canon, "2023-05-02", {
        camera: "Canon EOS R5",
        cameraMake: "Canon",
        cameraModel: "Canon EOS R5",
        lens: "RF24-70mm F2.8 L IS USM",
        iso: 100,
        aperture: 8,
        focalLength: 70,
        focalLength35mm: 70,
        shutterSeconds: 0.004,
      }),
      meta(phone, "2023-05-03", {
        camera: "Apple iPhone 15",
        cameraMake: "Apple",
        cameraModel: "iPhone 15",
        iso: 640,
        aperture: 1.78,
        focalLength: 6.86,
        focalLength35mm: 24,
        shutterSeconds: 2,
        lat: 0.5,
        lon: null,
      }),
      meta(bare, "2023-05-04", { iso: 0, aperture: 0, focalLength: Number.NaN, focalLength35mm: -1, shutterSeconds: 0 }),
      meta(clip, "2023-05-05", { format: "MP4" }),
    ]);
  });
  afterEach(() => t.close());

  const names = async (filter: LocalSearchFilter) =>
    (await searchLocalAssets(t.db, "", { filter, order: "oldest" })).map((r) => r.name);

  it("says when a new filter is set, and not for an empty range", () => {
    expect(hasLocalSearchFilter({ iso: {} })).toBe(false);
    expect(hasLocalSearchFilter({ iso: { min: 100 } })).toBe(true);
    expect(hasLocalSearchFilter({ make: "Canon" })).toBe(true);
    expect(hasLocalSearchFilter({ lens: "x" })).toBe(true);
    expect(hasLocalSearchFilter({ hasLocation: false })).toBe(true);
    expect(hasLocalSearchFilter({ extension: "jpg" })).toBe(true);
  });

  it("matches the maker and the lens exactly, ignoring case", async () => {
    expect(await names({ make: "canon" })).toEqual(["canon.CR3"]);
    expect(await names({ make: "Can" })).toEqual([]);
    expect(await names({ lens: "xf23mmf1.4 r lm wr" })).toEqual(["fuji.jpg"]);
    expect(await names({ lens: "XF23mm" })).toEqual([]);
  });

  it("filters ISO by an inclusive range; a photo without ISO never matches", async () => {
    expect(await names({ iso: { min: 640 } })).toEqual(["fuji.jpg", "phone.heic"]);
    expect(await names({ iso: { max: 640 } })).toEqual(["canon.CR3", "phone.heic"]);
    expect(await names({ iso: { min: 100, max: 100 } })).toEqual(["canon.CR3"]);
    expect(await names({ iso: { max: 100000 } })).not.toContain("bare.jpg");
  });

  it("filters the aperture as an f-number; a photo without one never matches", async () => {
    expect(await names({ aperture: { max: 2 } })).toEqual(["fuji.jpg", "phone.heic"]);
    expect(await names({ aperture: { min: 1.4, max: 1.4 } })).toEqual(["fuji.jpg"]);
    expect(await names({ aperture: { min: 0 } })).toEqual(["fuji.jpg", "canon.CR3", "phone.heic"]);
  });

  it("filters the focal length in mm; a photo without one never matches", async () => {
    expect(await names({ focal: { max: 30 } })).toEqual(["fuji.jpg", "phone.heic"]);
    expect(await names({ focal: { min: 6.86, max: 6.86 } })).toEqual(["phone.heic"]);
    expect(await names({ focal: { min: 0 } })).not.toContain("bare.jpg");
  });

  it("filters the 35 mm equivalent; a photo without one never matches", async () => {
    expect(await names({ focal35: { max: 24 } })).toEqual(["phone.heic"]);
    expect(await names({ focal35: { min: 24, max: 70 } })).toEqual(["fuji.jpg", "canon.CR3", "phone.heic"]);
    expect(await names({ focal35: { min: 0 } })).not.toContain("bare.jpg");
  });

  it("filters the shutter speed in seconds with the server's slack; a photo without one never matches", async () => {
    expect(await names({ shutter: { max: 1 / 60 } })).toEqual(["fuji.jpg", "canon.CR3"]);
    expect(await names({ shutter: { min: 1 / 60, max: 1 } })).toEqual(["fuji.jpg"]);
    expect(await names({ shutter: { max: 1 / 500 } })).toEqual([]);
    expect(await names({ shutter: { min: 1 / 250, max: 1 / 250 } })).toEqual(["canon.CR3"]);
    expect(await names({ shutter: { min: 1 } })).toEqual(["phone.heic"]);
    expect(await names({ shutter: { min: 0 } })).not.toContain("bare.jpg");
  });

  it("has a location only with both coordinates", async () => {
    expect(await names({ hasLocation: true })).toEqual(["fuji.jpg"]);
    expect(await names({ hasLocation: false })).toEqual(["canon.CR3", "phone.heic", "bare.jpg", "clip.mp4"]);
  });

  it("matches the file's extension with or without the dot, ignoring case", async () => {
    expect(await names({ extension: "cr3" })).toEqual(["canon.CR3"]);
    expect(await names({ extension: ".JPG" })).toEqual(["fuji.jpg", "bare.jpg"]);
    expect(await names({ extension: "mp" })).toEqual([]);
    expect(await names({ extension: "%" })).toEqual([]);
    expect(normalizeExtension(" .HEIC ")).toBe("heic");
    expect(normalizeExtension("j_g")).toBeNull();
  });

  it("combines the filters with AND", async () => {
    expect(await names({ make: "fujifilm", iso: { min: 1000 }, hasLocation: true, extension: "jpg" })).toEqual(["fuji.jpg"]);
    expect(await names({ make: "fujifilm", iso: { max: 1000 } })).toEqual([]);
  });

  it("lists makers and lenses with how many photos carry each", async () => {
    expect(await localMetadataValues(t.db, "make")).toEqual([
      { value: "Apple", count: 1 },
      { value: "Canon", count: 1 },
      { value: "FUJIFILM", count: 1 },
    ]);
    expect((await localMetadataValues(t.db, "lens")).map((v) => v.value)).toEqual(["RF24-70mm F2.8 L IS USM", "XF23mmF1.4 R LM WR"]);
    expect((await localMetadataValues(t.db, "camera")).map((v) => v.value)).toEqual(["Canon EOS R5", "iPhone 15", "X-T5"]);
  });
});
