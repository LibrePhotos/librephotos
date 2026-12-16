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
  locations: [] as { hash: string; patch: unknown }[],
  flags: [] as { field: string; hashes: string[]; value: boolean }[],
  flagKeys: null as Set<string> | null,
  newRatings: null as Record<string, number> | null,
  onFavorite: null as (() => Promise<void>) | null,
  fileRating: 0,
  ratingWrites: [] as number[],
  fileMd5: "a".repeat(32),
  real: new Map<string, string>(),
  failWith: null as number | null,
  answer: null as ((url: string) => Response) | null,
}));

function jwtFor(userId: number): string {
  const claims = btoa(JSON.stringify({ user_id: userId, exp: 4_102_444_800 })).replace(/=+$/, "");
  return `e30.${claims}.sig`;
}

vi.mock("../db/database", async () => ({ db: (await import("../test/nodeDb")).sharedNodeDb().db }));
vi.mock("../db/live", () => ({ createLiveStore: () => ({ use: () => [null, () => undefined], clear: () => undefined }) }));
vi.mock("../ipc", () => ({
  inTauri: true,
  imageInfo: async (path: string) => ({
    path,
    modifiedMs: 1,
    sidecarMs: null,
    rating: fake.fileRating,
    takenAt: null,
    caption: null,
    keywords: [],
    gps: null,
    sidecar: null,
    writableInFile: true,
    unread: null,
  }),
  writeMetadata: async (_path: string, edits: { rating?: number }) => {
    if (edits.rating !== undefined) {
      fake.fileRating = edits.rating;
      fake.ratingWrites.push(edits.rating);
    }
    fake.fileMd5 = fake.fileMd5 === "a".repeat(32) ? "b".repeat(32) : "c".repeat(32);
    return { modifiedMs: 2, sidecar: null, wroteFile: true };
  },
}));
vi.mock("../db/seams", () => ({
  md5File: async () => fake.fileMd5,
  statPaths: async (paths: string[]) =>
    paths.map(asked => {
      const path = fake.real.get(asked) ?? asked;
      return { path, folder: "/p", name: path.slice(3), size: 10, mtimeMs: 1, sidecarMs: null, kind: "image" };
    }),
}));
vi.mock("../lib/infoCache", () => ({ forgetInfo: () => undefined }));
vi.mock("./settings", () => ({ loadSettings: async () => ({ metadataTarget: "file" }) }));
vi.mock("../server/session", () => ({
  client: {},
  onSessionChange: () => () => undefined,
  signedInUser: () => fake.user,
  serverUrl: () => fake.server,
  accessToken: () => (fake.user === null ? null : jwtFor(fake.user)),
  loadSession: async () => undefined,
  sessionTokens: {
    getAccessToken: () => null,
    getRefreshToken: () => null,
    setAccessToken: () => undefined,
    clearTokens: () => undefined,
  },
}));
vi.mock("../server/transport", () => ({
  nativeFetch: async (url: string) =>
    fake.answer?.(url) ?? new Response("{}", { status: 200, headers: { "content-type": "application/json" } }),
}));
vi.mock("@librephotos/api-client/core", async importOriginal => {
  const real = await importOriginal<typeof import("@librephotos/api-client/core")>();
  const net = async (api: unknown) => {
    if (fake.offline) throw new TypeError("Failed to fetch");
    await (api as { get(endpoint: string): Promise<unknown> }).get("/ping/");
  };
  return {
    ...real,
    endpoints: {
      uploadExists: async (api: unknown, md5: string, userId: number) => {
        await net(api);
        return { exists: fake.known.has(`${fake.server}|${md5}${userId}`), photo_id: "p" };
      },
      setPhotoRating: async (api: unknown, hash: string, value: number) => {
        await net(api);
        if (fake.failWith !== null) throw new real.ApiError(fake.failWith, "/photosedit/rating/", "failed");
        fake.sent.push({ server: fake.server, hash, value });
      },
      updatePhoto: async (api: unknown, hash: string, patch: unknown) => {
        await net(api);
        fake.locations.push({ hash, patch });
        return {};
      },
      setPhotosFavorite: async (api: unknown, hashes: string[], value: boolean) => {
        await net(api);
        fake.flags.push({ field: "favorite", hashes, value });
        await fake.onFavorite?.();
        return { updated_hashes: hashes, not_updated_hashes: [], ...(fake.newRatings && { new_ratings: fake.newRatings }) };
      },
      setPhotosHidden: async (api: unknown, hashes: string[], value: boolean) => {
        await net(api);
        fake.flags.push({ field: "hidden", hashes, value });
        return { updated_hashes: hashes.filter(h => fake.flagKeys?.has(h) ?? true), not_updated_hashes: [] };
      },
      setPhotosArchived: async (api: unknown, hashes: string[], value: boolean) => {
        await net(api);
        fake.flags.push({ field: "archived", hashes, value });
        return { updated_hashes: hashes.filter(h => fake.flagKeys?.has(h) ?? true), not_updated_hashes: [] };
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

const {
  AccountChanged,
  EDIT_KIND,
  EARLIER_MD5S,
  LEGACY_EDIT_MARKER,
  adoptLegacyEdits,
  clientFor,
  discardStuckEdits,
  syncLocalFlags,
  queueServerEdit,
  sendEdit,
  wakeEditSync,
} = await import("./serverSync");
const realCore = await vi.importActual<typeof import("@librephotos/api-client/core")>("@librephotos/api-client/core");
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
    locations: [],
    flags: [],
    flagKeys: null,
    newRatings: null,
    onFavorite: null,
    fileRating: 0,
    ratingWrites: [],
    fileMd5: md5A,
    failWith: null,
    answer: null,
    real: new Map<string, string>(),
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

  const legacy = (userId: number, field: string, value: unknown, createdAt: number) =>
    enqueueOutboxEntry(testDb.db, EDIT_KIND, { md5: md5A, userId, field, value }, { key: `${md5A}${userId}:${field}`, now: createdAt });
  const switchedTo = (server: string, userId: number, at: number) => ({ account: { server, userId }, at });

  it("sends edits an older version queued, once, to the account signed in since then", async () => {
    fake.known.add(`${X}|${md5A}2`);
    await legacy(2, "rating", 4, 200);
    await legacy(2, "keywords", ["beach"], 300);
    expect(await adoptLegacyEdits(null, switchedTo(X, 2, 100))).toEqual({ adopted: 0, parked: 0 });
    expect(await adoptLegacyEdits({ server: X, userId: 2 }, switchedTo(X, 2, 100))).toEqual({ adopted: 2, parked: 0 });
    await drainRounds();
    expect(fake.sent).toEqual([{ server: X, hash: `${md5A}2`, value: 4 }]);
    expect(fake.addedTags).toEqual([`${md5A}2`]);
    expect(fake.removedTags).toEqual([]);
    expect(outbox()).toEqual([]);

    await legacy(2, "rating", 5, 400);
    expect(await adoptLegacyEdits({ server: X, userId: 2 }, switchedTo(X, 2, 100))).toEqual({ adopted: 0, parked: 1 });
    await drainRounds();
    expect(fake.sent).toHaveLength(1);
  });

  it("parks, and never sends, an older version's edit made before the last account switch, even with the same user id", async () => {
    fake.known.add(`${X}|${md5A}2`);
    fake.known.add(`${Y}|${md5A}2`);
    await legacy(2, "rating", 4, 50);
    expect(await adoptLegacyEdits({ server: X, userId: 2 }, switchedTo(X, 2, 100))).toEqual({ adopted: 0, parked: 1 });
    for (const server of [X, Y]) {
      fake.server = server;
      await drainRounds();
    }
    expect(fake.sent).toEqual([]);
    expect(outbox()).toEqual([{ state: "rejected", attempts: 1, last_error: LEGACY_EDIT_MARKER }]);
  });

  it("parks an older version's edit of another user, or when the live session is not the stored account, until discarded", async () => {
    fake.known.add(`${X}|${md5A}1`);
    await legacy(1, "rating", 4, 200);
    await legacy(2, "caption", "x", 200);
    expect(await adoptLegacyEdits({ server: Y, userId: 2 }, switchedTo(X, 2, 100))).toEqual({ adopted: 0, parked: 2 });
    fake.user = 1;
    await drainRounds();
    expect(fake.sent).toEqual([]);
    expect(await adoptLegacyEdits({ server: X, userId: 1 }, switchedTo(X, 1, 100))).toEqual({ adopted: 0, parked: 0 });
    expect(await discardStuckEdits()).toBe(2);
    expect(outbox()).toEqual([]);
  });

  it("checks the account again right before the request leaves, not only when the send starts", async () => {
    const urls: string[] = [];
    const api = clientFor({ server: X, userId: 2 }, async input => {
      urls.push(String(input));
      return new Response(JSON.stringify({ status: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    await realCore.endpoints.setPhotoRating(api, "h", 3).catch(() => undefined);
    expect(urls).toHaveLength(1);
    expect(urls[0]?.startsWith(`${X}/api/`)).toBe(true);
    const switching = realCore.endpoints.setPhotoRating(api, "h", 4);
    fake.server = Y;
    await expect(switching).rejects.toBeInstanceOf(AccountChanged);
    fake.server = X;
    fake.user = 3;
    await expect(realCore.endpoints.setPhotoRating(api, "h", 5)).rejects.toBeInstanceOf(AccountChanged);
    expect(urls).toHaveLength(1);
  });

  it("counts a repeated server error toward giving up, but not a gateway error", async () => {
    fake.known.add(`${X}|${md5A}2`);
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { rating: 4 });
    fake.failWith = 503;
    testDb.sqlite.exec("UPDATE outbox SET next_attempt_at = NULL");
    await drainRounds(1);
    expect(outbox()).toEqual([{ state: "failed", attempts: 0, last_error: "HTTP 503" }]);
    fake.failWith = 500;
    testDb.sqlite.exec("UPDATE outbox SET next_attempt_at = NULL");
    await drainRounds(1);
    expect(outbox()).toEqual([{ state: "failed", attempts: 1, last_error: "HTTP 500" }]);
    fake.failWith = null;
  });

  const page = (status: number) => () =>
    new Response("<html>Sign in</html>", { status, headers: { "content-type": "text/html" } });

  async function tryTimes(n: number): Promise<void> {
    for (let i = 0; i < n; i++) {
      testDb.sqlite.exec("UPDATE outbox SET next_attempt_at = NULL");
      await drainRounds(1);
    }
  }

  it.each([
    ["a proxy's 404", page(404)],
    ["a proxy's 403", page(403)],
    ["a captive portal's 200", page(200)],
  ])("keeps an edit through %s, however long it lasts, and sends it afterwards", async (_name, answer) => {
    fake.known.add(`${X}|${md5A}2`);
    fake.answer = answer;
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { rating: 4 });
    await tryTimes(20);
    expect(outbox()).toMatchObject([{ state: "failed", attempts: 0 }]);
    fake.answer = null;
    await tryTimes(1);
    expect(fake.sent).toMatchObject([{ value: 4 }]);
    expect(outbox()).toEqual([]);
  });

  it("stops after eight tries when the running server answers one edit with a page every time", async () => {
    fake.known.add(`${X}|${md5A}2`);
    const imageTag = () =>
      new Response('{"image_tag":"1.3.0","git_hash":"abc"}', { headers: { "content-type": "application/json" } });
    fake.answer = url => (url.endsWith("/imagetag/") ? imageTag() : page(404)());
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { rating: 4 });
    await tryTimes(20);
    expect(outbox()).toEqual([{ state: "failed", attempts: 8, last_error: "HTTP 404" }]);
  });

  it("refuses an edit at once when the server itself does", async () => {
    fake.known.add(`${X}|${md5A}2`);
    const body = JSON.stringify({ errors: [{ field: "detail", message: "Not found.", code: "not_found" }] });
    fake.answer = () => new Response(body, { status: 404, headers: { "content-type": "application/json" } });
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { rating: 4 });
    await tryTimes(1);
    expect(outbox()).toMatchObject([{ state: "rejected", last_error: "HTTP 404: Not found." }]);
  });

  it("remembers a photo's MD5 before saving into it even while signed out", async () => {
    fake.user = null;
    fake.server = null;
    const file = { path: "/p/a.jpg", name: "a.jpg", size: 10, modifiedMs: 1, kind: "image" as const };
    await savePhotoEdit(file, { rating: 2 });
    const [row] = testDb.rows("SELECT key, value FROM app_meta WHERE key LIKE ?", `${EARLIER_MD5S}%`);
    expect(row?.value).toBe(JSON.stringify([md5A]));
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

  it("sends a new or removed location, the newest one last", async () => {
    fake.known.add(`${X}|${md5A}2`);
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { location: { lat: 1, lon: 2 } });
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { location: { lat: 46.02, lon: 7.75 } });
    await drainRounds();
    expect(fake.locations.at(-1)).toEqual({ hash: `${md5A}2`, patch: { exif_gps_lat: 46.02, exif_gps_lon: 7.75 } });
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { location: null });
    await drainRounds();
    expect(fake.locations.at(-1)).toEqual({ hash: `${md5A}2`, patch: { exif_gps_lat: null, exif_gps_lon: null } });
    expect(await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, {})).toBe(0);
  });

  const flagged = (hidden: number, flagSync: number) =>
    testDb.sqlite.exec(
      `INSERT INTO local_asset (id, uri, name, hash, hidden, archived, flag_sync) VALUES ('h', '/p/h.jpg', 'h.jpg', '${md5A}2', ${hidden}, 0, ${flagSync})`,
    );
  const flagSync = () => testDb.rows("SELECT flag_sync FROM local_asset WHERE id = 'h'");

  it("hides a photo on the server too and sends only the flags that changed", async () => {
    fake.known.add(`${X}|${md5A}2`);
    flagged(1, 1);
    expect(await syncLocalFlags()).toBe(1);
    await drainRounds();
    expect(fake.flags).toEqual([{ field: "hidden", hashes: [`${md5A}2`], value: true }]);
    expect(flagSync()).toEqual([{ flag_sync: 0 }]);
    expect(await syncLocalFlags()).toBe(0);
  });

  it("sends a Hide made while signed out once the account signs in again", async () => {
    fake.known.add(`${X}|${md5A}2`);
    fake.user = null;
    flagged(1, 1);
    expect(await syncLocalFlags()).toBe(0);
    expect(flagSync()).toEqual([{ flag_sync: 1 }]);
    fake.user = 2;
    expect(await syncLocalFlags()).toBe(1);
    await drainRounds();
    expect(fake.flags).toEqual([{ field: "hidden", hashes: [`${md5A}2`], value: true }]);
  });

  it("keeps the mark when the photo changes again while its flag is being queued", async () => {
    fake.known.add(`${X}|${md5A}2`);
    flagged(1, 1);
    const first = syncLocalFlags();
    testDb.sqlite.exec(`UPDATE local_asset SET hidden = 0, flag_sync = 1 WHERE id = 'h'`);
    await first;
    await syncLocalFlags();
    await drainRounds();
    expect(fake.flags.at(-1)).toEqual({ field: "hidden", hashes: [`${md5A}2`], value: false });
    expect(flagSync()).toEqual([{ flag_sync: 0 }]);
  });

  it("hides the photo by its id when the server keys it by another hash, and tries again when nothing changed", async () => {
    fake.known.add(`${X}|${md5A}2`);
    fake.flagKeys = new Set(["p"]);
    flagged(1, 1);
    await syncLocalFlags();
    await drainRounds();
    expect(fake.flags.map(f => f.hashes)).toEqual([[`${md5A}2`], ["p"]]);
    expect(outbox()).toEqual([]);
    testDb.sqlite.exec("DELETE FROM local_asset");
    fake.flagKeys = new Set();
    flagged(0, 1);
    await syncLocalFlags();
    await drainRounds(1);
    expect(outbox()).toEqual([expect.objectContaining({ state: "failed", attempts: 1 })]);
  });

  it("keeps two keyword edits queued while offline instead of the second replacing the first", async () => {
    fake.known.add(`${X}|${md5A}2`);
    fake.offline = true;
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { keywords: ["a"] }, []);
    await queueServerEdit({ server: X, userId: 2, md5s: [md5A] }, { keywords: ["a", "b"] }, ["a"]);
    expect(testDb.rows("SELECT id FROM outbox")).toHaveLength(2);
  });

  const picture = { path: "/p/a.jpg", name: "a.jpg", size: 10, modifiedMs: 1, kind: "image" as const };
  const hashA = `${md5A}2`;

  it("asks the server to take a favorite away and then gives the file the rating the server went back to", async () => {
    fake.known.add(`${X}|${hashA}`);
    fake.newRatings = { [hashA]: 3 };
    await savePhotoEdit(picture, { favorite: false, rating: 0 });
    await drainRounds();
    expect(fake.flags).toEqual([{ field: "favorite", hashes: [hashA], value: false }]);
    expect(fake.sent).toEqual([]);
    expect(fake.ratingWrites).toEqual([0, 3]);
    expect(testDb.rows("SELECT rating FROM local_asset WHERE uri = '/p/a.jpg'")).toEqual([{ rating: 3 }]);
    expect(outbox()).toEqual([]);
  });

  it("keeps its own rating when an older server does not say which one it gave", async () => {
    fake.known.add(`${X}|${hashA}`);
    await savePhotoEdit(picture, { favorite: false, rating: 0 });
    await drainRounds();
    expect(fake.flags).toHaveLength(1);
    expect(fake.ratingWrites).toEqual([0]);
    expect(outbox()).toEqual([]);
  });

  it("leaves stars given while the favorite was on its way, and sends them after it", async () => {
    fake.known.add(`${X}|${hashA}`);
    fake.newRatings = { [hashA]: 3 };
    fake.onFavorite = async () => {
      fake.onFavorite = null;
      await savePhotoEdit(picture, { rating: 0 });
    };
    await savePhotoEdit(picture, { favorite: false, rating: 0 });
    await drainRounds();
    expect(fake.ratingWrites).toEqual([0, 0]);
    expect(fake.sent).toEqual([{ server: X, hash: hashA, value: 0 }]);
  });

  it("leaves a rating another program wrote into the file meanwhile", async () => {
    fake.known.add(`${X}|${hashA}`);
    fake.newRatings = { [hashA]: 3 };
    fake.onFavorite = async () => {
      fake.fileRating = 1;
    };
    await savePhotoEdit(picture, { favorite: false, rating: 0 });
    await drainRounds();
    expect(fake.ratingWrites).toEqual([0]);
    expect(fake.fileRating).toBe(1);
  });

  it("sends only the newest of a favorite and a rating that wait for the same photo", async () => {
    fake.known.add(`${X}|${hashA}`);
    const target = { server: X, userId: 2, md5s: [md5A] };
    fake.user = null;
    await queueServerEdit(target, { rating: 2 });
    await queueServerEdit(target, { favorite: true, rating: 4 });
    expect(outbox()).toHaveLength(1);
    fake.user = 2;
    await drainRounds();
    expect([fake.sent, fake.flags.length]).toEqual([[], 1]);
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

  it("keeps the edits of a picture opened under another spelling on its row", async () => {
    fake.real.set("/p/a.jpg", "/p/A.jpg");
    const file = { path: "/p/a.jpg", name: "a.jpg", size: 10, modifiedMs: 1, kind: "image" as const };
    await savePhotoEdit(file, { rating: 3 });
    await savePhotoEdit(file, { caption: "same row" });
    expect(testDb.rows("SELECT uri, rating, caption FROM local_asset")).toEqual([{ uri: "/p/A.jpg", rating: 3, caption: "same row" }]);
  });
});
