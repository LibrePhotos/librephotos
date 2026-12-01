import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  server: "https://x.example" as string | null,
  user: 2 as number | null,
  offline: false,
  known: new Set<string>(),
  sent: [] as { server: string | null; hash: string; value: number }[],
  removedTags: [] as number[],
  addedTags: [] as string[],
  serverTags: [] as { id: number; name: string }[],
  fileMd5: "a".repeat(32),
}));

vi.mock("../db/database", async () => ({ db: (await import("../test/nodeDb")).sharedNodeDb().db }));
vi.mock("../db/live", () => ({ createLiveStore: () => ({ use: () => [null, () => undefined], clear: () => undefined }) }));
vi.mock("../ipc", () => ({
  inTauri: true,
  writeMetadata: async () => {
    fake.fileMd5 = fake.fileMd5 === "a".repeat(32) ? "b".repeat(32) : "c".repeat(32);
    return { modifiedMs: 2, sidecar: null, wroteFile: true };
  },
}));
vi.mock("../db/seams", () => ({
  md5File: async () => fake.fileMd5,
  statPaths: async (paths: string[]) =>
    paths.map(path => ({ path, folder: "/p", name: path.slice(3), size: 10, mtimeMs: 1, kind: "image" })),
}));
vi.mock("../lib/infoCache", () => ({ forgetInfo: () => undefined }));
vi.mock("./settings", () => ({ loadSettings: async () => ({ metadataTarget: "file" }) }));
vi.mock("../server/session", () => ({
  client: {},
  onSessionChange: () => () => undefined,
  signedInUser: () => fake.user,
  serverUrl: () => fake.server,
}));
vi.mock("@librephotos/api-client/core", async importOriginal => {
  const real = await importOriginal<typeof import("@librephotos/api-client/core")>();
  const net = async () => {
    if (fake.offline) throw new TypeError("Failed to fetch");
  };
  return {
    ...real,
    endpoints: {
      uploadExists: async (_c: unknown, md5: string, userId: number) => {
        await net();
        return { exists: fake.known.has(`${fake.server}|${md5}${userId}`), photo_id: "p" };
      },
      setPhotoRating: async (_c: unknown, hash: string, value: number) => {
        await net();
        fake.sent.push({ server: fake.server, hash, value });
      },
      fetchPhotoTags: async () => fake.serverTags,
      removePhotosFromTag: async (_c: unknown, id: number) => {
        fake.removedTags.push(id);
      },
      createTag: async (_c: unknown, name: string) => ({ id: 100, name }),
      addPhotosToTag: async (_c: unknown, _id: number, hashes: string[]) => {
        fake.addedTags.push(...hashes);
      },
    },
  };
});

const { EDIT_KIND, LEGACY_EDIT_ERROR, queueServerEdit, rejectLegacyEdits, sendEdit, wakeEditSync } = await import("./serverSync");
const { savePhotoEdit } = await import("./photoEdits");
const { settle, sharedNodeDb } = await import("../test/nodeDb");
const testDb = sharedNodeDb();
const { enqueueOutboxEntry } = await import("@librephotos/local-db");

const md5A = "a".repeat(32);
const md5B = "b".repeat(32);
const X = "https://x.example";
const Y = "https://y.example";

async function drainRounds(n = 5): Promise<void> {
  for (let i = 0; i < n; i++) {
    wakeEditSync();
    await settle();
  }
}

const outbox = () => testDb.rows("SELECT state, attempts, last_error FROM outbox ORDER BY id");

beforeEach(() => {
  testDb.sqlite.exec("DELETE FROM outbox; DELETE FROM app_meta; DELETE FROM local_asset;");
  Object.assign(fake, {
    server: X,
    user: 2,
    offline: false,
    known: new Set<string>(),
    sent: [],
    removedTags: [],
    addedTags: [],
    serverTags: [],
    fileMd5: md5A,
  });
});

describe("server edit sync", { timeout: 60_000 }, () => {
  it("sends the signed-in account's edits past an older edit of another account", async () => {
    fake.known.add(`${X}|${md5B}2`);
    await queueServerEdit({ server: X, userId: 1, md5s: [md5A] }, { rating: 3 });
    await queueServerEdit({ server: X, userId: 2, md5s: [md5B] }, { rating: 5 });
    await drainRounds();
    expect(fake.sent).toEqual([{ server: X, hash: `${md5B}2`, value: 5 }]);
    expect(outbox()).toEqual([{ state: "pending", attempts: 0, last_error: null }]);
  });

  it("keeps an edit for the server it was made on when another server has the same user id", async () => {
    fake.known.add(`${X}|${md5A}2`);
    fake.known.add(`${Y}|${md5A}2`);
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { rating: 4 });
    fake.server = Y;
    await drainRounds();
    expect(fake.sent).toEqual([]);
    fake.server = X;
    await drainRounds();
    expect(fake.sent).toEqual([{ server: X, hash: `${md5A}2`, value: 4 }]);
  });

  it("parks an edit queued before the server was recorded instead of sending it to whichever server is signed in", async () => {
    fake.known.add(`${X}|${md5A}2`);
    await enqueueOutboxEntry(testDb.db, EDIT_KIND, { md5: md5A, userId: 2, field: "rating", value: 4 }, { key: `${md5A}2:rating` });
    expect(await rejectLegacyEdits()).toBe(1);
    await drainRounds();
    expect(fake.sent).toEqual([]);
    expect(outbox()).toEqual([{ state: "rejected", attempts: 1, last_error: LEGACY_EDIT_ERROR }]);
  });

  it("does not count network failures, so an edit made offline is sent once online", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      let now = Date.UTC(2026, 10, 1);
      vi.setSystemTime(now);
      fake.known.add(`${X}|${md5A}2`);
      fake.offline = true;
      await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { rating: 4 });
      for (let i = 0; i < 12; i++) {
        now += 24 * 3600 * 1000;
        vi.setSystemTime(now);
        await drainRounds(1);
      }
      expect(outbox()).toEqual([{ state: "failed", attempts: 0, last_error: "Failed to fetch" }]);
      fake.offline = false;
      now += 24 * 3600 * 1000;
      vi.setSystemTime(now);
      await drainRounds(1);
      expect(fake.sent).toEqual([{ server: X, hash: `${md5A}2`, value: 4 }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("changes only the keywords the edit changed, keeping a tag added on the server meanwhile", async () => {
    fake.known.add(`${X}|${md5A}2`);
    fake.serverTags = [
      { id: 1, name: "beach" },
      { id: 2, name: "added-on-the-web" },
      { id: 3, name: "old" },
    ];
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { keywords: ["beach", "sunset"] }, ["beach", "old"]);
    const [entry] = testDb.rows("SELECT payload FROM outbox");
    const body: unknown = JSON.parse(String(entry?.payload));
    expect(body).toMatchObject({ payload: { value: { add: ["sunset"], remove: ["old"] } } });
    await drainRounds();
    expect(fake.removedTags).toEqual([3]);
    expect(fake.addedTags).toEqual([`${md5A}2`]);
    expect(await sendEdit({ server: X, md5s: [md5A], userId: 2, field: "keywords", value: { add: [], remove: ["gone"] } })).toBe("sent");
    expect(fake.removedTags).toEqual([3]);
  });

  it("keeps two keyword edits queued while offline instead of the second replacing the first", async () => {
    fake.known.add(`${X}|${md5A}2`);
    fake.offline = true;
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { keywords: ["a"] }, []);
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { keywords: ["a", "b"] }, ["a"]);
    expect(testDb.rows("SELECT id FROM outbox")).toHaveLength(2);
  });

  it("keeps sending edits saved into the photo file to the photo the server knows", async () => {
    fake.known.add(`${X}|${md5A}2`);
    const file = { path: "/p/a.jpg", name: "a.jpg", size: 10, modifiedMs: 1, kind: "image" as const };
    for (const rating of [3, 4, 5]) {
      await savePhotoEdit(file, { rating });
      await drainRounds();
    }
    expect(fake.fileMd5).toBe("c".repeat(32));
    expect(fake.sent).toEqual([3, 4, 5].map(value => ({ server: X, hash: `${md5A}2`, value })));
  });
});
