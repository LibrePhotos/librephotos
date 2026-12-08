import { claimExistenceChecks, claimNextUpload, enqueueBackups, MAX_ATTEMPTS, switchFolderAccount, UPLOAD_TOO_LARGE } from "@librephotos/local-db";
import { ApiError, type ApiClient, type RequestOptions } from "@librephotos/api-client/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createNodeDb, type NodeDb } from "../test/nodeDb";

const state = vi.hoisted(() => ({
  nodeDb: null as NodeDb | null,
  url: "https://photos.example" as string | null,
  user: 1 as number | null,
  sent: [] as string[],
  headers: [] as (Headers | undefined)[],
  answer: (_endpoint: string, _options: RequestOptions): Promise<unknown> => Promise.resolve({}),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => undefined)) }));
vi.mock("../ipc", () => ({ inTauri: false }));
vi.mock("../db/database", () => ({
  get db() {
    return state.nodeDb?.db;
  },
  hub: { watch: () => () => undefined },
}));
vi.mock("../db/seams", () => ({
  statPaths: (paths: string[]) =>
    Promise.resolve(paths.map(path => ({ path, folder: "C:/pics", name: "a.jpg", size: SIZE, mtimeMs: 1000, kind: "image" }))),
  md5File: () => Promise.resolve(MD5),
}));
vi.mock("./session", () => {
  const request = <T>(endpoint: string, options: RequestOptions = {}): Promise<T> => {
    state.sent.push(endpoint);
    state.headers.push(options.headers instanceof Headers ? options.headers : undefined);
    const signal = options.signal ?? null;
    if (signal?.aborted) return Promise.reject(signal.reason);
    return new Promise<T>((resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
      state.answer(endpoint, options).then(value => resolve(value as T), reject);
    });
  };
  const client: ApiClient = {
    request,
    get: endpoint => request(endpoint, { method: "GET" }),
    post: (endpoint, body) => request(endpoint, { method: "POST", body }),
    patch: (endpoint, body) => request(endpoint, { method: "PATCH", body }),
    delete: (endpoint, body) => request(endpoint, { method: "DELETE", body }),
    getBlob: endpoint => request(endpoint, { method: "GET" }),
    resolveBaseUrl: () => `${state.url ?? ""}/api`,
  };
  return {
    client,
    isSignedIn: () => state.user !== null,
    loadSession: () => Promise.resolve(),
    onSessionChange: () => () => undefined,
    serverUrl: () => state.url,
    signedInUser: () => state.user,
  };
});

const MD5 = "0123456789abcdef0123456789abcdef";
const CHUNK = 1_000_000;
const SIZE = CHUNK * 3;

const { checkServerInstance, runCheck, runUpload, setUploadsPaused, stopJobsOfOtherAccounts } = await import("./backup");

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return { promise, resolve };
}

async function until(ok: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !ok(); i++) await new Promise<void>(resolve => setImmediate(resolve));
  expect(ok()).toBe(true);
}

function seed(t: NodeDb): void {
  t.sqlite.exec(`INSERT INTO local_album (id, title, backup_selection, source, path) VALUES ('f1', 'pics', 1, 'folder', 'C:/pics');
    INSERT INTO local_asset (id, name, type, uri, hash, size_bytes, modified_at, folder)
      VALUES ('x', 'a.jpg', 'image', 'C:/pics/a.jpg', '${MD5}1', ${SIZE}, 1000, 'C:/pics');
    INSERT INTO local_album_asset (album_id, asset_id) VALUES ('f1', 'x');
    INSERT INTO upload_queue (asset_id, state, progress, attempts, enqueued_at) VALUES ('x', 'pending', 0, 0, 1);`);
}

const row = (t: NodeDb) => t.rows("SELECT state, upload_id, upload_offset, enqueued_at FROM upload_queue WHERE asset_id = 'x'")[0];

async function switchToBob(t: NodeDb): Promise<void> {
  state.user = 2;
  stopJobsOfOtherAccounts();
  await switchFolderAccount(t.db, 2);
  await enqueueBackups(t.db, 2);
}

describe("the backup engine", () => {
  let t: NodeDb;
  beforeEach(() => {
    t = createNodeDb();
    state.nodeDb = t;
    state.url = "https://photos.example";
    state.user = 1;
    state.sent = [];
    state.headers = [];
    setUploadsPaused(false);
    seed(t);
  });

  it("never applies an existence answer for the account it switched away from", async () => {
    const [item] = await claimExistenceChecks(t.db, 1);
    if (!item) throw new Error("nothing claimed");
    const alice = deferred<unknown>();
    state.answer = () => alice.promise;
    const checked = runCheck(item);
    await until(() => state.sent.length === 1);
    await switchToBob(t);
    expect(row(t)).toMatchObject({ state: "pending", enqueued_at: 2 });
    alice.resolve({ exists: true, photo_id: "alice-photo" });
    await checked;
    expect(row(t)).toMatchObject({ state: "pending", enqueued_at: 2 });
    expect(t.rows("SELECT hash FROM local_asset WHERE id = 'x'")).toEqual([{ hash: `${MD5}2` }]);
  });

  it("stops an upload of the old account and leaves the new account's row alone", async () => {
    const first = deferred<unknown>();
    state.answer = endpoint => {
      if (endpoint.startsWith("/exists/")) return Promise.resolve({ exists: false });
      if (endpoint === "/upload/") return first.promise;
      return Promise.resolve({ job_id: "j1", photo_id: "p1" });
    };
    const job = await claimNextUpload(t.db);
    if (!job) throw new Error("nothing claimed");
    const uploading = runUpload(job);
    await until(() => state.sent.includes("/upload/"));
    await switchToBob(t);
    const [bobsCheck] = await claimExistenceChecks(t.db, 1);
    expect(bobsCheck?.enqueued_at).toBe(2);
    first.resolve({ upload_id: "u1", offset: CHUNK });
    await uploading;
    expect(state.sent.filter(e => e === "/upload/")).toHaveLength(1);
    expect(state.sent).not.toContain("/upload/complete/");
    expect(row(t)).toMatchObject({ state: "checking", upload_id: null, upload_offset: 0, enqueued_at: 2 });
  });

  it("stops the file in progress when uploads are paused and resumes it later", async () => {
    let offset = 0;
    const first = deferred<void>();
    state.answer = endpoint => {
      if (endpoint.startsWith("/exists/")) return Promise.resolve({ exists: false });
      if (endpoint === "/upload/") {
        offset += CHUNK;
        const answer = { upload_id: "u1", offset };
        return offset === 2 * CHUNK ? first.promise.then(() => answer) : Promise.resolve(answer);
      }
      return Promise.resolve({ job_id: "j1", photo_id: "p1" });
    };
    const job = await claimNextUpload(t.db);
    if (!job) throw new Error("nothing claimed");
    const uploading = runUpload(job);
    await until(() => state.sent.filter(e => e === "/upload/").length === 2);
    setUploadsPaused(true);
    first.resolve();
    expect(await uploading).toEqual({ offline: false });
    expect(state.sent.filter(e => e === "/upload/")).toHaveLength(2);
    expect(state.sent).not.toContain("/upload/complete/");
    expect(row(t)).toMatchObject({ state: "pending", upload_id: "u1", upload_offset: CHUNK });

    setUploadsPaused(false);
    offset = CHUNK;
    const again = await claimNextUpload(t.db);
    if (!again) throw new Error("nothing claimed");
    await runUpload(again);
    expect(state.sent.filter(e => e === "/upload/")).toHaveLength(4);
    expect(row(t)).toMatchObject({ state: "done" });
  });

  const PAGE = new ApiError(404, "/upload/", "API error: 404");
  const REFUSED = new ApiError(403, "/upload/", "API error: 403", { detail: "File type not allowed" }, "File type not allowed");
  const serverUp = (up: boolean) => (up ? Promise.resolve({ image_tag: "1.8.0", git_hash: "abc" }) : Promise.reject(PAGE));
  const queued = () => t.rows("SELECT state, attempts FROM upload_queue WHERE asset_id = 'x'")[0];

  it.each([
    ["puts it back in line while something else answers for the server", PAGE, false, { state: "pending", attempts: 0 }, true],
    ["counts a try when the server is up and the page comes all the same", PAGE, true, { state: "failed", attempts: 1 }, false],
    ["fails it when the upload view itself refuses it", REFUSED, false, { state: "failed", attempts: 1 }, false],
  ])("an upload that gets a 4xx: %s", async (_name, error, up, left, offline) => {
    const job = await claimNextUpload(t.db);
    if (!job) throw new Error("nothing claimed");
    state.answer = endpoint => {
      if (endpoint === "/imagetag/") return serverUp(up);
      return endpoint.startsWith("/exists/") ? Promise.resolve({ exists: false, photo_id: null }) : Promise.reject(error);
    };
    expect(await runUpload(job)).toEqual({ offline });
    expect(queued()).toEqual(left);
  });

  const ranges = () =>
    state.sent.flatMap((endpoint, i) => (endpoint === "/upload/" ? [state.headers[i]?.get("Content-Range")?.split("/")[0] ?? null] : []));

  it("sends a file in parts under the 1 MB default of an nginx proxy", async () => {
    let offset = 0;
    state.answer = endpoint => {
      if (endpoint.startsWith("/exists/")) return Promise.resolve({ exists: false });
      if (endpoint === "/upload/") {
        offset += CHUNK;
        return Promise.resolve({ upload_id: "u1", offset });
      }
      return Promise.resolve({ job_id: "j1", photo_id: "p1" });
    };
    const job = await claimNextUpload(t.db);
    if (!job) throw new Error("nothing claimed");
    await runUpload(job);
    expect(CHUNK).toBeLessThan(1024 * 1024);
    expect(ranges()).toEqual(["bytes 0-999999", "bytes 1000000-1999999", "bytes 2000000-2999999"]);
    expect(row(t)).toMatchObject({ state: "done" });
  });

  it("gives a file up at once when the proxy refuses a part as too large", async () => {
    const tooLarge = new ApiError(413, "/upload/", "API error: 413", "<html><title>413 Request Entity Too Large</title></html>");
    state.answer = endpoint => {
      if (endpoint.startsWith("/exists/")) return Promise.resolve({ exists: false });
      if (endpoint === "/imagetag/") return serverUp(true);
      return Promise.reject(tooLarge);
    };
    const job = await claimNextUpload(t.db);
    if (!job) throw new Error("nothing claimed");
    expect(await runUpload(job)).toEqual({ offline: false });
    expect(state.sent.filter(e => e === "/upload/")).toHaveLength(1);
    expect(t.rows("SELECT state, attempts, last_error FROM upload_queue WHERE asset_id = 'x'")[0]).toEqual({
      state: "failed",
      attempts: MAX_ATTEMPTS,
      last_error: UPLOAD_TOO_LARGE,
    });
    expect(await claimNextUpload(t.db, Number.MAX_SAFE_INTEGER)).toBeNull();
  });

  it("continues from the server's offset when its answer to a part was lost", async () => {
    t.sqlite.exec("UPDATE upload_queue SET upload_id = 'u1', upload_offset = 1000000 WHERE asset_id = 'x'");
    const mismatch = new ApiError(400, "/upload/", "API error: 400", { detail: "Offsets do not match", offset: 2 * CHUNK }, "Offsets do not match");
    let first = true;
    state.answer = endpoint => {
      if (endpoint.startsWith("/exists/")) return Promise.resolve({ exists: false });
      if (endpoint === "/upload/") {
        if (first) {
          first = false;
          return Promise.reject(mismatch);
        }
        return Promise.resolve({ upload_id: "u1", offset: SIZE });
      }
      return Promise.resolve({ job_id: "j1", photo_id: "p1" });
    };
    const job = await claimNextUpload(t.db);
    if (!job) throw new Error("nothing claimed");
    await runUpload(job);
    expect(ranges()).toEqual(["bytes 1000000-1999999", "bytes 2000000-2999999"]);
    expect(row(t)).toMatchObject({ state: "done" });
  });

  it("starts a file again when its upload expired on the server after the last part", async () => {
    t.sqlite.exec(`UPDATE upload_queue SET upload_id = 'u1', upload_offset = ${SIZE} WHERE asset_id = 'x'`);
    const expired = new ApiError(410, "/upload/complete/", "API error: 410", { detail: "Upload has expired" }, "Upload has expired");
    let offset = 0;
    let expire = true;
    state.answer = endpoint => {
      if (endpoint.startsWith("/exists/")) return Promise.resolve({ exists: false });
      if (endpoint === "/imagetag/") return serverUp(true);
      if (endpoint === "/upload/") {
        offset += CHUNK;
        return Promise.resolve({ upload_id: "u2", offset });
      }
      if (expire) {
        expire = false;
        return Promise.reject(expired);
      }
      return Promise.resolve({ job_id: "j1", photo_id: "p1" });
    };
    const job = await claimNextUpload(t.db);
    if (!job) throw new Error("nothing claimed");
    await runUpload(job);
    expect(state.sent.filter(e => e === "/upload/")).toHaveLength(0);
    expect(row(t)).toMatchObject({ state: "failed", upload_id: null, upload_offset: 0 });

    const again = await claimNextUpload(t.db, Number.MAX_SAFE_INTEGER);
    if (!again) throw new Error("nothing claimed");
    await runUpload(again);
    expect(ranges()).toEqual(["bytes 0-999999", "bytes 1000000-1999999", "bytes 2000000-2999999"]);
    expect(row(t)).toMatchObject({ state: "done" });
  });

  it.each([
    [400, "No scan directory configured"],
    [403, "Token has expired"],
  ])("keeps the stored upload when the completion answers %i %s", async (status, detail) => {
    t.sqlite.exec(`UPDATE upload_queue SET upload_id = 'u1', upload_offset = ${SIZE} WHERE asset_id = 'x'`);
    const refused = new ApiError(status, "/upload/complete/", `API error: ${status}`, { detail }, detail);
    state.answer = endpoint => {
      if (endpoint.startsWith("/exists/")) return Promise.resolve({ exists: false });
      if (endpoint === "/imagetag/") return serverUp(true);
      if (endpoint === "/upload/") return Promise.resolve({ upload_id: "u2", offset: CHUNK });
      return Promise.reject(refused);
    };
    const job = await claimNextUpload(t.db);
    if (!job) throw new Error("nothing claimed");
    await runUpload(job);
    expect(state.sent.filter(e => e === "/upload/")).toHaveLength(0);
    expect(row(t)).toMatchObject({ upload_id: "u1", upload_offset: SIZE });
  });

  it.each([
    [400, "md5 checksum does not match"],
    [400, "Upload has already been marked as complete"],
    [404, "Not found."],
  ])("forgets the stored upload when the completion answers %i %s", async (status, detail) => {
    t.sqlite.exec(`UPDATE upload_queue SET upload_id = 'u1', upload_offset = ${SIZE} WHERE asset_id = 'x'`);
    const stale = new ApiError(status, "/upload/complete/", `API error: ${status}`, { detail }, detail);
    state.answer = endpoint => {
      if (endpoint.startsWith("/exists/")) return Promise.resolve({ exists: false });
      if (endpoint === "/imagetag/") return serverUp(true);
      return Promise.reject(stale);
    };
    const job = await claimNextUpload(t.db);
    if (!job) throw new Error("nothing claimed");
    await runUpload(job);
    expect(row(t)).toMatchObject({ state: "failed", upload_id: null, upload_offset: 0 });
  });

  it("asks again later whether the server has a photo when a page answers for the server", async () => {
    const [item] = await claimExistenceChecks(t.db, 1);
    if (!item) throw new Error("nothing claimed");
    state.answer = endpoint => (endpoint === "/imagetag/" ? serverUp(false) : Promise.reject(PAGE));
    await expect(runCheck(item)).rejects.toBe(PAGE);
    expect(queued()).toEqual({ state: "pending", attempts: 0 });
  });

  const countsPayload = (databaseId: string) => ({
    photos: 0,
    persons: 0,
    user_albums: 0,
    auto_albums: 0,
    thing_albums: 0,
    place_albums: 0,
    tags: 0,
    server_time: "2026-12-08T00:00:00Z",
    database_id: databaseId,
  });

  async function backedUpOn(databaseId: string): Promise<void> {
    state.answer = () => Promise.resolve(countsPayload(databaseId));
    expect(await checkServerInstance(true)).toBe(false);
    t.sqlite.exec("UPDATE upload_queue SET state = 'done', progress = 1 WHERE asset_id = 'x'");
  }

  it("keeps finished uploads when the server cannot be asked, and waits before asking again", async () => {
    let now = Date.now();
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    await backedUpOn("db-1");
    for (const failure of [new TypeError("Failed to fetch"), new ApiError(502, "/sync/counts/", "API error: 502")]) {
      now += 11 * 60_000;
      state.answer = () => Promise.reject(failure);
      const sent = state.sent.length;
      expect(await checkServerInstance()).toBe(false);
      expect(await checkServerInstance()).toBe(false);
      expect(state.sent.length).toBe(sent + 1);
      expect(row(t)).toMatchObject({ state: "done" });
    }
    state.answer = () => Promise.resolve({ ...countsPayload("db-2"), database_id: "" });
    expect(await checkServerInstance(true)).toBe(false);
    expect(row(t)).toMatchObject({ state: "done" });
    clock.mockRestore();
  });

  it("drops a database_id that arrives after a sign-in to another account", async () => {
    await backedUpOn("db-1");
    const alice = deferred<unknown>();
    state.answer = () => alice.promise;
    const checked = checkServerInstance(true);
    await until(() => state.sent.at(-1) === "/sync/counts/");
    state.user = 2;
    alice.resolve(countsPayload("db-2"));
    expect(await checked).toBe(false);
    expect(row(t)).toMatchObject({ state: "done" });
    state.user = 1;
    state.answer = () => Promise.resolve(countsPayload("db-1"));
    expect(await checkServerInstance(true)).toBe(false);
    expect(row(t)).toMatchObject({ state: "done" });
  });

  it("checks and resends finished uploads when the server database_id changes after a reinstall", async () => {
    let serverDbId = "db-1";
    let serverHasPhoto = false;
    let uploadChunks = 0;
    state.answer = endpoint => {
      if (endpoint === "/sync/counts/") return Promise.resolve(countsPayload(serverDbId));
      if (endpoint.startsWith("/exists/")) return Promise.resolve({ exists: serverHasPhoto });
      if (endpoint === "/upload/") {
        uploadChunks += 1;
        return Promise.resolve({ upload_id: "u1", offset: uploadChunks * CHUNK });
      }
      serverHasPhoto = true;
      return Promise.resolve({ job_id: "j1", photo_id: "p1" });
    };

    expect(await checkServerInstance(true)).toBe(false);
    const job1 = await claimNextUpload(t.db);
    if (!job1) throw new Error("nothing claimed");
    await runUpload(job1);
    expect(row(t)).toMatchObject({ state: "done" });
    expect(uploadChunks).toBe(3);

    expect(await checkServerInstance(true)).toBe(false);
    expect(row(t)).toMatchObject({ state: "done" });

    serverDbId = "db-2";
    serverHasPhoto = false;
    uploadChunks = 0;
    expect(await checkServerInstance(true)).toBe(true);
    expect(row(t)).toMatchObject({ state: "pending" });

    const [recheck] = await claimExistenceChecks(t.db, 1);
    if (!recheck) throw new Error("nothing claimed for existence recheck");
    await runCheck(recheck);
    const job2 = await claimNextUpload(t.db);
    if (!job2) throw new Error("nothing claimed for re-upload");
    await runUpload(job2);
    expect(uploadChunks).toBe(3);
    expect(row(t)).toMatchObject({ state: "done" });
  });
});
