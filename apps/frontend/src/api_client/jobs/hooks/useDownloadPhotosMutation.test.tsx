/**
 * The zip archive is fetched from /media/zip/<uuid>, which the backend serves
 * in every deployment (it appends the user id itself). The download stays
 * pending until the archive is saved, a failed status check or job stops the
 * poll with one failure toast, and cancelPhotoDownloads() stops it without one.
 */
import { POLL_ARCHIVE_MS } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { cancelPhotoDownloads, useDownloadPhotosMutation } from "./useDownloadPhotosMutation";

const stubs = vi.hoisted(() => ({
  post: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
  get: vi.fn<(endpoint: string) => Promise<unknown>>(),
  delete: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
  downloadFailed: vi.fn<() => void>(),
  downloadCompleted: vi.fn<() => void>(),
  downloadNotFound: vi.fn<(count: number) => void>(),
  downloadIncomplete: vi.fn<(included: number, total: number) => void>(),
}));

vi.mock("../../api", () => ({
  apiClient: { post: stubs.post, get: stubs.get, delete: stubs.delete },
}));
vi.mock("../../urls", () => ({ serverAddress: "" }));
vi.mock("../../../service/notifications", () => ({
  notification: {
    downloadStarting: () => {},
    downloadFailed: stubs.downloadFailed,
    downloadCompleted: stubs.downloadCompleted,
    downloadNotFound: stubs.downloadNotFound,
    downloadIncomplete: stubs.downloadIncomplete,
  },
}));

const UUID = "0b4f4c5e-6f1a-4c55-9d3e-8a7b6c5d4e3f";
let mutate: ReturnType<typeof useDownloadPhotosMutation>["mutateAsync"];
let logSpy: MockInstance<typeof console.log>;
let errorSpy: MockInstance<typeof console.error>;

function Harness() {
  mutate = useDownloadPhotosMutation().mutateAsync;
  return null;
}

const ZIP_HEADERS = new Headers({ "Content-Type": "application/x-zip-compressed" });
// Stands in for fetch: the hook reads only ok, the type in headers and blob() of the archive response.
type Answer = Pick<Response, "ok" | "blob" | "headers"> & Partial<Pick<Response, "status">>;
const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Answer>>();
const MISSING = { ok: false, status: 404, headers: new Headers(), blob: async () => new Blob([]) };

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", fetchMock);
  window.URL.createObjectURL = vi.fn(() => "blob:zip");
  window.URL.revokeObjectURL = vi.fn<(url: string) => void>();
  fetchMock.mockResolvedValue({ ok: true, headers: ZIP_HEADERS, blob: async () => new Blob(["zip"]) });
  stubs.post.mockResolvedValue({ url: UUID, job_id: "job-1" });
  stubs.delete.mockResolvedValue({});
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
        <Harness />
      </QueryClientProvider>
    );
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Starts a download and returns its promise, with a flag that says whether it has settled. */
function startDownload(imageHashes = ["a"]) {
  const outcome = { settled: false, error: undefined as unknown };
  const promise = mutate({ image_hashes: imageHashes, userId: 7 }).then(
    () => {
      outcome.settled = true;
    },
    (err: unknown) => {
      outcome.settled = true;
      outcome.error = err;
    }
  );
  return { promise, outcome };
}

describe("useDownloadPhotosMutation", () => {
  it("stays pending until the archive is saved, then deletes the zip and reports completion", async () => {
    stubs.get.mockResolvedValueOnce({ status: "PENDING" }).mockResolvedValueOnce({ status: "SUCCESS" });
    let finishBlob: ((blob: Blob) => void) | undefined;
    fetchMock.mockResolvedValueOnce({
      ok: true,
      headers: ZIP_HEADERS,
      blob: () =>
        new Promise<Blob>(resolve => {
          finishBlob = resolve;
        }),
    });
    const { promise, outcome } = startDownload();

    await advance(POLL_ARCHIVE_MS);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(outcome.settled).toBe(false);

    await advance(POLL_ARCHIVE_MS);
    expect(fetchMock).toHaveBeenCalledWith(`/media/zip/${UUID}`, expect.objectContaining({ credentials: "include" }));
    expect(outcome.settled).toBe(false);

    await act(async () => {
      finishBlob?.(new Blob(["zip"]));
      await promise;
    });
    expect(outcome.settled).toBe(true);
    expect(stubs.delete).toHaveBeenCalledWith(`/delete/zip/${UUID}`);
    expect(stubs.downloadCompleted).toHaveBeenCalledTimes(1);
    expect(stubs.downloadFailed).not.toHaveBeenCalled();
  });

  it("reports a failure to start the archive job, which used to pass silently", async () => {
    stubs.post.mockRejectedValue(new Error("500"));
    const { promise, outcome } = startDownload();
    await promise;

    expect(outcome.error).toBeInstanceOf(Error);
    expect(stubs.get).not.toHaveBeenCalled();
    expect(stubs.downloadFailed).toHaveBeenCalledTimes(1);
  });

  it("logs nothing to the console on success or failure", async () => {
    stubs.get.mockRejectedValue(new Error("404"));
    const { promise } = startDownload();
    await advance(POLL_ARCHIVE_MS);
    await promise;

    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("stops polling after a failed status check, with one failure toast", async () => {
    stubs.get.mockRejectedValue(new Error("404"));
    const { promise, outcome } = startDownload();

    await advance(POLL_ARCHIVE_MS);
    await advance(POLL_ARCHIVE_MS * 2);
    await promise;

    expect(stubs.get).toHaveBeenCalledTimes(1);
    expect(stubs.downloadFailed).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(outcome.error).toBeInstanceOf(Error);
  });

  it("stops polling when the archive job failed, with one failure toast", async () => {
    stubs.get.mockResolvedValue({ status: "FAILURE" });
    const { promise, outcome } = startDownload();

    await advance(POLL_ARCHIVE_MS);
    await advance(POLL_ARCHIVE_MS);
    await promise;

    expect(stubs.get).toHaveBeenCalledTimes(1);
    expect(stubs.downloadFailed).toHaveBeenCalledTimes(1);
    expect(outcome.settled).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("cancelPhotoDownloads stops polling and saves nothing, without a failure toast", async () => {
    stubs.get.mockResolvedValue({ status: "PENDING" });
    const { promise, outcome } = startDownload();

    await advance(POLL_ARCHIVE_MS);
    expect(stubs.get).toHaveBeenCalledTimes(1);

    act(() => cancelPhotoDownloads());
    await promise;
    await advance(POLL_ARCHIVE_MS * 5);

    expect(outcome.settled).toBe(true);
    expect(stubs.get).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(stubs.downloadFailed).not.toHaveBeenCalled();
    expect(stubs.downloadCompleted).not.toHaveBeenCalled();
  });

  it("says how many files are in the ZIP when some were missing, instead of calling it completed", async () => {
    stubs.get.mockResolvedValue({ status: "SUCCESS", files_included: 18, files_total: 20 });
    const { promise } = startDownload(["a", "b"]);
    await advance(POLL_ARCHIVE_MS);
    await promise;

    expect(stubs.downloadIncomplete).toHaveBeenCalledWith(18, 20);
    expect(stubs.downloadCompleted).not.toHaveBeenCalled();
    expect(stubs.delete).toHaveBeenCalledWith(`/delete/zip/${UUID}`);
  });

  it("calls a ZIP with every file completed", async () => {
    stubs.get.mockResolvedValue({ status: "SUCCESS", files_included: 20, files_total: 20 });
    const { promise } = startDownload(["a", "b"]);
    await advance(POLL_ARCHIVE_MS);
    await promise;

    expect(stubs.downloadCompleted).toHaveBeenCalledOnce();
    expect(stubs.downloadIncomplete).not.toHaveBeenCalled();
  });

  it("says that no file could be found, and saves no empty ZIP", async () => {
    stubs.get.mockResolvedValue({ status: "FAILURE", files_not_found: true });
    const { promise } = startDownload(["a", "b"]);
    await advance(POLL_ARCHIVE_MS);
    await promise;

    expect(stubs.downloadNotFound).toHaveBeenCalledWith(2);
    expect(stubs.downloadFailed).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe("for one photo with one file", () => {
    const SINGLE = { job_id: null, url: null, file: { image_hash: "a", name: "IMG_1.jpg", video: false } };
    const IMAGE = {
      ok: true,
      headers: new Headers({ "Content-Type": "image/jpeg" }),
      blob: async () => new Blob(["x"]),
    };

    it("saves the file itself under its own name, without a ZIP job", async () => {
      stubs.post.mockResolvedValue(SINGLE);
      fetchMock.mockResolvedValue(IMAGE);
      const names: string[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
      await startDownload().promise;

      expect(stubs.post.mock.lastCall?.[1]).toMatchObject({ image_hashes: ["a"], allow_single_file: true });
      expect(fetchMock.mock.lastCall?.[0]).toBe("/media/photos/a?original=1");
      expect(names).toEqual(["IMG_1.jpg"]);
      expect(stubs.get).not.toHaveBeenCalled();
      expect(stubs.delete).not.toHaveBeenCalled();
      expect(stubs.downloadCompleted).toHaveBeenCalledOnce();
    });

    const JOB = { job_id: "job-1", url: UUID };
    const REFUSED = { ...MISSING, status: 403 };
    function expectStarts(...allowSingleFile: boolean[]) {
      expect(stubs.post).toHaveBeenCalledTimes(allowSingleFile.length);
      allowSingleFile.forEach((allowed, index) =>
        expect(stubs.post.mock.calls[index]?.[1]).toMatchObject({ allow_single_file: allowed })
      );
    }

    it("packs a file the proxy may not read, which the job can", async () => {
      stubs.post.mockResolvedValueOnce(SINGLE).mockResolvedValueOnce(JOB);
      stubs.get.mockResolvedValue({ status: "SUCCESS", files_included: 1, files_total: 1 });
      fetchMock.mockResolvedValueOnce(REFUSED);
      const { promise, outcome } = startDownload();
      await advance(POLL_ARCHIVE_MS);
      await promise;

      expect(outcome.error).toBeUndefined();
      expectStarts(true, false);
      expect(stubs.downloadCompleted).toHaveBeenCalledOnce();
      expect(stubs.downloadFailed).not.toHaveBeenCalled();
    });

    it("says that the file could not be found when the job does not find it either", async () => {
      stubs.post.mockResolvedValueOnce(SINGLE).mockResolvedValueOnce(JOB);
      stubs.get.mockResolvedValue({ status: "FAILURE", files_included: 0, files_total: 1, files_not_found: true });
      fetchMock.mockResolvedValueOnce(MISSING);
      const { promise, outcome } = startDownload();
      await advance(POLL_ARCHIVE_MS);
      await promise;

      expect(outcome.error).toBeInstanceOf(Error);
      expectStarts(true, false);
      expect(stubs.downloadNotFound).toHaveBeenCalledWith(1);
      expect(stubs.downloadCompleted).not.toHaveBeenCalled();
      expect(stubs.downloadFailed).not.toHaveBeenCalled();
    });

    it("tries the archive once only, and not after a broken connection", async () => {
      stubs.post.mockResolvedValue(SINGLE);
      fetchMock.mockResolvedValue(REFUSED);
      await startDownload().promise;
      expectStarts(true, false);
      expect(stubs.downloadFailed).toHaveBeenCalledOnce();

      stubs.post.mockClear();
      fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
      await startDownload().promise;
      expectStarts(true);
    });

    it("does not start again when the download was cancelled", async () => {
      stubs.post.mockResolvedValue(SINGLE);
      fetchMock.mockImplementation(async () => {
        cancelPhotoDownloads();
        return REFUSED;
      });
      await startDownload().promise;

      expectStarts(true);
      expect(stubs.downloadFailed).not.toHaveBeenCalled();
    });
  });

  it("cancelPhotoDownloads with nothing running does nothing", () => {
    expect(() => cancelPhotoDownloads()).not.toThrow();
  });
});
