import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MetadataEdits } from "../ipc";

const fake = vi.hoisted(() => ({
  target: "sidecar",
  gps: { lat: 52.5, lon: 13.5 } as { lat: number; lon: number } | null,
  exported: [] as unknown[],
}));

vi.mock("../db/database", async () => ({ db: (await import("../test/nodeDb")).sharedNodeDb().db, hub: { watch: () => () => undefined } }));
vi.mock("../db/live", () => ({ createLiveStore: () => ({ use: () => [null, () => undefined], clear: () => undefined }) }));
vi.mock("../ipc", () => ({
  inTauri: true,
  imageInfo: async (path: string) => ({
    path,
    modifiedMs: 1000,
    sidecarMs: null,
    rating: 2,
    takenAt: "2020-01-01T10:00:00",
    caption: "in the file",
    keywords: ["file"],
    gps: fake.gps,
    sidecar: null,
    writableInFile: true,
    unread: null,
  }),
  writeMetadata: async () => ({ modifiedMs: 1000, sidecar: null, sidecarMs: null, wroteFile: false }),
  exportEdited: async (...asked: unknown[]) => {
    fake.exported = asked;
    return "D:/photos/a-edited.jpg";
  },
}));
vi.mock("../db/seams", () => ({
  md5File: async () => "a".repeat(32),
  statPaths: async (paths: string[]) =>
    paths.map(path => ({ path, folder: "D:/photos", name: "a.jpg", size: 100, mtimeMs: 1000, sidecarMs: null, kind: "image" })),
}));
vi.mock("../lib/infoCache", () => ({ forgetInfo: () => undefined, errorText: String }));
vi.mock("./settings", () => ({ loadSettings: async () => ({ metadataTarget: fake.target }) }));
vi.mock("../server/session", () => ({
  client: {},
  onSessionChange: () => () => undefined,
  signedInUser: () => null,
  serverUrl: () => null,
  accessToken: () => null,
  loadSession: async () => undefined,
}));

const { sharedNodeDb } = await import("../test/nodeDb");
const { openPictureEdit, savePictureEdit } = await import("./pictureEdits");
const { savePhotoEdit } = await import("./photoEdits");
const { exportPicture } = await import("./exportPicture");

const PHOTO = { path: "D:/photos/a.jpg", name: "a.jpg", size: 100, modifiedMs: 1000, kind: "image" as const };
const IN_FILE: MetadataEdits = {
  rating: 2,
  caption: "in the file",
  keywords: ["file"],
  takenAt: "2020-01-01T10:00:00",
  location: { lat: 52.5, lon: 13.5 },
};

async function exportedDetails(): Promise<unknown> {
  expect(await exportPicture(PHOTO)).toBe("D:/photos/a-edited.jpg");
  expect(fake.exported.slice(0, 3)).toEqual([PHOTO.path, { modifiedMs: 1000, size: 100 }, '{"version":1,"light":{"exposure":1}}']);
  return fake.exported[3];
}

beforeEach(async () => {
  for (const table of ["local_photo_edit", "local_asset"]) sharedNodeDb().sqlite.exec(`DELETE FROM ${table}`);
  fake.target = "sidecar";
  const { stamp } = await openPictureEdit(PHOTO.path);
  const settings = { version: 1 as const, light: { exposure: 1 } };
  await savePictureEdit(PHOTO.path, stamp, 0, { settings, history: [], history_cursor: -1 }, { width: 6, height: 4 });
});

describe("the details an exported copy gets", () => {
  it("are those of the photo", async () => {
    expect(await exportedDetails()).toEqual(IN_FILE);
  });

  it("have no location once it was removed, also while the file still has one", async () => {
    await savePhotoEdit(PHOTO, { location: null });
    expect(await exportedDetails()).toEqual({ ...IN_FILE, location: null });
  });

  it("include what is kept only in this app", async () => {
    fake.target = "app";
    const kept = { rating: 5, caption: "by hand", keywords: ["mine"], takenAt: "2021-02-03T04:05:06", location: { lat: 1, lon: 2 } };
    await savePhotoEdit(PHOTO, kept);
    expect(await exportedDetails()).toEqual(kept);
  });
});
