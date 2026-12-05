import { photoGridKeys, POLL_ACTIVE_MS, POLL_IDLE_MS, type LibraryPreparation } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { useLibraryPreparationQuery } from "../../api_client/jobs/hooks";
import { LibraryRefresher } from "./LibraryRefresher";

const stubs = vi.hoisted(() => ({
  get: vi.fn<(endpoint: string) => Promise<unknown>>(),
  job: null as { job_id: string } | null,
  user: { photo_count: 0 },
}));

vi.mock("../../api_client/api", () => ({ apiClient: { get: stubs.get }, queryClient: {} }));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
}));
vi.mock("../../hooks/useJobQueue", () => ({ useJobQueue: () => ({ busy: stubs.job !== null, job: stubs.job }) }));

function preparation(
  scan: Partial<LibraryPreparation["scan"]>,
  watch?: LibraryPreparation["watch"]
): LibraryPreparation {
  return {
    watch,
    scan: { state: "idle", current: 0, target: 0, last_finished_job: null, ...scan },
    folder_problem: null,
    recognition: { state: "ready", current: 0, target: 0 },
    download: null,
  };
}

let root: Root;
let queryClient: QueryClient;
let refreshes: number;

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    await vi.advanceTimersByTimeAsync(10);
  });
}

function Watcher() {
  useLibraryPreparationQuery({ watch: true });
  return null;
}

async function render(watch = false) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <LibraryRefresher />
        {watch ? <Watcher /> : null}
      </QueryClientProvider>
    );
  });
  await advance(0);
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.useFakeTimers();
  stubs.get.mockReset();
  stubs.job = null;
  stubs.user = { photo_count: 0 };
  root = createRoot(document.createElement("div"));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  refreshes = 0;
  const { invalidateQueries } = queryClient;
  vi.spyOn(queryClient, "invalidateQueries").mockImplementation((filters, options) => {
    if (filters?.queryKey === photoGridKeys.all) refreshes += 1;
    return invalidateQueries.call(queryClient, filters, options);
  });
});

afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  vi.useRealTimers();
});

it("shows the photos while the scan runs and when it ends, without a reload", async () => {
  stubs.get.mockResolvedValue(preparation({ state: "running", current: 0, target: 40 }));
  await render();
  expect(refreshes).toBe(0);

  stubs.get.mockResolvedValue(preparation({ state: "running", current: 5, target: 40 }));
  await advance(POLL_ACTIVE_MS);
  expect(refreshes).toBe(1);

  stubs.get.mockResolvedValue(preparation({ last_finished_job: "a" }));
  await advance(POLL_ACTIVE_MS);
  expect(refreshes).toBe(2);
});

it("asks nothing more once the scan is over", async () => {
  stubs.user = { photo_count: 40 };
  stubs.get.mockResolvedValue(preparation({ last_finished_job: "a" }));
  await render();
  await advance(POLL_ACTIVE_MS * 100);

  expect(stubs.get).toHaveBeenCalledTimes(1);
  expect(refreshes).toBe(0);
});

it("shows what the watch of the library folders read, without a reload", async () => {
  stubs.user = { photo_count: 40 };
  const watched = { on: true, network: false, limited: false, looked_at: null };
  stubs.get.mockResolvedValue(preparation({ last_finished_job: "a" }, watched));
  await render();

  stubs.get.mockResolvedValue(preparation({ last_finished_job: "b" }, watched));
  await advance(POLL_IDLE_MS);

  expect(refreshes).toBe(1);
});

it("notices a scan another device started by the job queue", async () => {
  stubs.user = { photo_count: 40 };
  stubs.get.mockResolvedValue(preparation({ last_finished_job: "a" }));
  await render();

  stubs.get.mockResolvedValue(preparation({ last_finished_job: "b" }));
  stubs.job = { job_id: "b" };
  await render();

  expect(refreshes).toBe(1);
});

it("keeps looking while an empty timeline is watched", async () => {
  stubs.get.mockResolvedValue(preparation({}));
  await render(true);

  stubs.get.mockResolvedValue(preparation({ last_finished_job: "a" }));
  await advance(15_000);

  expect(refreshes).toBe(1);
});
