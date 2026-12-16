import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiClient } from "@librephotos/api-client/core";
import type { LibraryFile } from "./api";

const seen = vi.hoisted(() => ({ asked: [] as string[], created: [] as number[], added: [] as number[], failAdd: false }));

vi.mock("../db/database", () => ({ db: {} }));
vi.mock("@librephotos/local-db", () => ({
  serverPhotoIdsOf: async (_db: unknown, ids: readonly string[]) =>
    new Map(ids.filter(id => id.startsWith("stored")).map(id => [id, `photo-${id}`])),
}));
vi.mock("../edits/photoEdits", () => ({
  favoriteMinRating: async () => 4,
  earlierMd5s: async (id: string) => (id === "edited" ? ["a".repeat(32), "f".repeat(32)] : []),
}));
vi.mock("../server/session", () => ({ client: {}, onSessionChange: () => () => undefined, signedInUser: () => 2 }));
vi.mock("./api", () => ({}));
vi.mock("@librephotos/api-client/core", async importOriginal => ({
  ...(await importOriginal<typeof import("@librephotos/api-client/core")>()),
  endpoints: {
    uploadExists: async (_api: unknown, md5: string, userId: number) => {
      seen.asked.push(`${md5.slice(0, 1)}${userId}`);
      if (md5.startsWith("e")) throw new Error("offline");
      return md5.startsWith("a") ? { exists: true, photo_id: `id-${md5.slice(0, 1)}` } : { exists: false };
    },
    createUserAlbum: async (_api: unknown, title: string, ids: string[]) => {
      seen.created.push(ids.length);
      return { id: 9, title };
    },
    addPhotosToUserAlbum: async (_api: unknown, _id: number, _title: string, ids: string[]) => {
      if (seen.failAdd) throw new Error("server error");
      seen.added.push(ids.length);
      return { id: 9 };
    },
  },
}));

const { ALBUM_CHUNK, addFilesToAlbum } = await import("./serverApi");

const file = (id: string, md5: string | null) => ({ id, name: id, md5 }) as LibraryFile;
const api = {} as ApiClient;
const names = (files: readonly LibraryFile[]) => files.map(f => f.name).sort();

beforeEach(() => {
  Object.assign(seen, { asked: [], created: [], added: [], failAdd: false });
});

describe("addFilesToAlbum", () => {
  it("uses the stored server photo, then the picture's MD5, then the MD5s it had before an edit", async () => {
    const files = [
      file("stored-1", "b".repeat(32)),
      file("a1", "a".repeat(32)),
      file("edited", "f".repeat(32)),
      file("b", "b".repeat(32)),
    ];
    const result = await addFilesToAlbum(files, { album: { id: 9, title: "Trip" } }, api, 2);
    expect(names(result.done)).toEqual(["a1", "edited", "stored-1"]);
    expect(names(result.skipped)).toEqual(["b"]);
    expect(seen.added).toEqual([2]);
    expect(seen.asked.sort()).toEqual(["a2", "a2", "b2", "f2"]);
  });

  it("creates a new album with the first chunk and adds the rest to it", async () => {
    const files = Array.from({ length: ALBUM_CHUNK * 2 + 1 }, (_, i) => file(`stored-${i}`, null));
    const progress: string[] = [];
    const result = await addFilesToAlbum(files, { title: "Big" }, api, 2, {
      onProgress: p => progress.push(`${p.label ?? ""} ${p.finished}/${p.total}`),
    });
    expect(seen.created).toEqual([ALBUM_CHUNK]);
    expect(seen.added).toEqual([ALBUM_CHUNK, 1]);
    expect(result.done).toHaveLength(files.length);
    expect(progress.slice(-4)).toEqual([
      `Adding 0/${files.length}`,
      `Adding ${ALBUM_CHUNK}/${files.length}`,
      `Adding ${ALBUM_CHUNK * 2}/${files.length}`,
      `Adding ${files.length}/${files.length}`,
    ]);
    expect(progress[0]).toMatch(/^Looking up /);
  });

  it("reports lookups and adds that failed, and adds nothing once stopped", async () => {
    seen.failAdd = true;
    const failed = await addFilesToAlbum(
      [file("e", "e".repeat(32)), file("a1", "a".repeat(32))],
      { album: { id: 9, title: "T" } },
      api,
      2,
    );
    expect(failed.failed.map(f => [f.item.name, f.error]).sort()).toEqual([
      ["a1", "server error"],
      ["e", "offline"],
    ]);
    seen.failAdd = false;
    const stopped = await addFilesToAlbum([file("stored-1", null), file("stored-2", null)], { title: "T" }, api, 2, {
      shouldStop: () => true,
    });
    expect(stopped.stopped).toBe(true);
    expect(names(stopped.pending)).toEqual(["stored-1", "stored-2"]);
    expect(seen.created).toEqual([]);
  });
});
