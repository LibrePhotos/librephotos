import { jsonResponse, makeMockClient } from "@/test/test-utils";
import { emptyTrashToasts, followJob } from "./followJob";

const job = (overrides: Record<string, unknown> = {}) => ({
  id: 41,
  job_id: "j1",
  queued_at: "2026-12-07T10:00:00Z",
  started_at: null,
  finished_at: null,
  finished: false,
  failed: false,
  cancelled: false,
  job_type: 12,
  job_type_str: "Empty Trash",
  started_by: { id: 1, username: "me", first_name: "", last_name: "" },
  progress_current: 0,
  progress_target: 1,
  result: null,
  ...overrides,
});

const page = (results: unknown[], next: string | null = null) => ({ count: results.length, next, previous: null, results });

const fast = { intervalMs: 1 };

const t = (key: string, options?: Record<string, number>) => `${key}${options ? JSON.stringify(options) : ""}`;

describe("followJob", () => {
  it("waits until the job is listed, then until it has finished", async () => {
    const answers = [
      jsonResponse(page([], "next")),
      jsonResponse(page([job()])),
      jsonResponse(job()),
      jsonResponse(job({ finished: true, result: { deleted: 2 } })),
    ];
    const client = makeMockClient(async () => answers.shift() ?? jsonResponse({}, 500));
    const ended = await followJob(client, "j1", new AbortController().signal, fast);
    expect(ended?.result).toEqual({ deleted: 2 });
    expect(answers).toEqual([]);
  });

  it("gives up when the job is not listed on the last page or is gone", async () => {
    const unlisted = makeMockClient(async () => jsonResponse(page([job({ job_id: "other" })])));
    expect(await followJob(unlisted, "j1", new AbortController().signal, fast)).toBeNull();
    const answers = [jsonResponse(page([job()])), jsonResponse({ detail: "Not found." }, 404)];
    const removed = makeMockClient(async () => answers.shift() ?? jsonResponse({}, 500));
    expect(await followJob(removed, "j1", new AbortController().signal, fast)).toBeNull();
  });

  it("keeps polling through a dropped connection or a server error", async () => {
    const answers = [
      () => Promise.reject(new TypeError("Network request failed")),
      () => Promise.resolve(jsonResponse(page([job()]))),
      () => Promise.resolve(jsonResponse({ detail: "unavailable" }, 503)),
      () => Promise.resolve(jsonResponse(job({ finished: true, result: { deleted: 1 } }))),
    ];
    const client = makeMockClient(() => (answers.shift() ?? (() => Promise.resolve(jsonResponse({}, 500))))());
    const ended = await followJob(client, "j1", new AbortController().signal, fast);
    expect(ended?.result).toEqual({ deleted: 1 });
  });

  it("gives up with an unknown outcome once its time is over", async () => {
    const notListed = makeMockClient(async () => jsonResponse(page([job({ job_id: "other" })], "next")));
    expect(await followJob(notListed, "j1", new AbortController().signal, { ...fast, lookupTimeoutMs: 5 })).toBeNull();
    const running = makeMockClient(async (url) => jsonResponse(url.includes("/jobs/41/") ? job() : page([job()])));
    expect(await followJob(running, "j1", new AbortController().signal, { ...fast, timeoutMs: 5 })).toBeNull();
  });

  it("stops when it is aborted", async () => {
    const controller = new AbortController();
    const client = makeMockClient(async () => {
      controller.abort(new Error("left the trash"));
      return jsonResponse(page([job()]));
    });
    await expect(followJob(client, "j1", controller.signal, fast)).rejects.toThrow("left the trash");
  });
});

describe("emptyTrashToasts", () => {
  it("reports deleted, failed and kept photos like the web app", () => {
    expect(emptyTrashToasts(null, t)).toEqual([{ level: "info", message: "library.emptyTrashUnknown" }]);
    expect(emptyTrashToasts({ cancelled: true, failed: false, result: null }, t)).toEqual([
      { level: "info", message: "library.emptyTrashCancelled" },
    ]);
    expect(emptyTrashToasts({ cancelled: false, failed: true, result: null }, t)).toEqual([
      { level: "error", message: "library.emptyTrashJobFailed" },
    ]);
    expect(emptyTrashToasts({ cancelled: false, failed: false, result: { deleted: 0 } }, t)).toEqual([
      { level: "info", message: 'library.emptyTrashDone{"count":0}' },
    ]);
    expect(
      emptyTrashToasts(
        { cancelled: false, failed: true, result: { deleted: 4, failed_count: 1, unrecognised_count: 2 } },
        t
      )
    ).toEqual([
      { level: "error", message: 'library.emptyTrashWithErrors{"deleted":4,"count":1}' },
      { level: "error", message: 'library.emptyTrashKeptUnrecognised{"count":2}' },
    ]);
    expect(emptyTrashToasts({ cancelled: false, failed: false, result: { deleted: 0, drive_away_count: 3 } }, t)).toEqual(
      [{ level: "error", message: 'library.emptyTrashKeptDriveAway{"count":3}' }]
    );
  });
});
