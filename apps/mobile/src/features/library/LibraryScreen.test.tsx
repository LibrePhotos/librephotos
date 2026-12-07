import { Alert, type AlertButton } from "react-native";
import { fireEvent, waitFor } from "@testing-library/react-native";
import { jsonResponse, makeMockClient, renderWithProviders } from "@/test/test-utils";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";
import { LibraryScreen } from "./LibraryScreen";

function job(id: number, overrides: object = {}) {
  return {
    job_id: `job-${id}`,
    queued_at: "2026-12-01T10:00:00Z",
    started_at: "2026-12-01T10:01:00Z",
    finished_at: null,
    finished: false,
    failed: false,
    cancelled: false,
    job_type: 1,
    job_type_str: "Scan Photos",
    started_by: { id: 1, username: "ada", first_name: "Ada", last_name: "" },
    progress_current: 5,
    progress_target: 10,
    id,
    ...overrides,
  };
}

const STATS = {
  num_photos: 120,
  num_missing_photos: 3,
  num_faces: 40,
  num_people: 4,
  num_unknown_faces: 2,
  num_labeled_faces: 30,
  num_inferred_faces: 8,
  num_albumauto: 6,
  num_albumdate: 20,
  num_albumuser: 2,
  num_places: 5,
};

const STATUS = {
  photo_count: 120,
  stages: [
    { key: "thumbnails", remaining: 0, unmatched: 0, running_job: null, last_run: null },
    { key: "places", remaining: 7, unmatched: 0, running_job: null, last_run: null },
    { key: "search", remaining: 2, unmatched: 0, running_job: { job_id: "s", progress_current: 1, progress_target: 4 }, last_run: null },
  ],
};

type Request = { url: string; method: string };

function client({
  user = {},
  jobs = [job(7, { finished: true, finished_at: "2026-12-01T10:05:00Z" })],
  busy = false,
  running = null,
  status = STATUS,
}: { user?: object; jobs?: object[]; busy?: boolean; running?: object | null; status?: object } = {}) {
  const sent: Request[] = [];
  const api = makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") sent.push({ url, method });
    if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, is_superuser: false, ...user });
    if (url.includes("/rqavailable/")) return jsonResponse({ status: true, queue_can_accept_job: !busy, job_detail: running });
    if (url.includes("/days/")) return jsonResponse({ results: [{ id: 20260101, date: "2026-01-01", location: "", numberOfItems: 20 }] });
    if (url.includes("/stats/")) return jsonResponse(STATS);
    if (url.includes("/library/processing-status/run/")) return jsonResponse({ status: true, job_id: "places-job" });
    if (url.includes("/library/processing-status/")) return jsonResponse(status);
    if (url.includes("/scanphotos/")) return jsonResponse({ status: true, job_id: "job-9" });
    if (url.includes("/autoalbumgen/")) return jsonResponse({ status: true, job_id: "events" });
    if (url.includes("/deletemissingphotos")) return jsonResponse({ status: true, job_id: "missing" });
    if (url.includes("/cancel/")) return jsonResponse({ status: true });
    if (url.match(/\/jobs\/\d+\/$/) && method === "DELETE") return new Response(null, { status: 204 });
    if (url.includes("/jobs/")) return jsonResponse({ count: jobs.length, next: null, previous: null, results: jobs });
    return jsonResponse({}, 404);
  });
  return { api, sent };
}

function confirmAlerts() {
  return jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons?: AlertButton[]) => {
    buttons?.find((button) => button.style === "destructive")?.onPress?.();
  });
}

describe("LibraryScreen", () => {
  beforeEach(() => {
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    globalThis.__mockNetworkConnected = true;
  });
  afterEach(() => jest.restoreAllMocks());

  it("shows the server counts, the processing status and the user's jobs", async () => {
    const { api } = client();
    const { getByTestId, queryByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("count-photos-value")).toHaveTextContent("100"));
    expect(getByTestId("count-photos")).toHaveTextContent(/\/ 20 days/);
    expect(getByTestId("count-people")).toHaveTextContent(/\/ 40 faces/);
    expect(getByTestId("count-events-value")).toHaveTextContent("6");
    expect(queryByTestId("count-albums")).toBeNull();
    await waitFor(() => expect(getByTestId("stage-places-status")).toHaveTextContent("7 missing"));
    expect(getByTestId("stage-thumbnails-status")).toHaveTextContent("Done");
    expect(getByTestId("stage-search-status")).toHaveTextContent("Running · 1 of 4");
    await waitFor(() => expect(getByTestId("job-7-status")).toHaveTextContent("Done"));
  });

  it("follows the scan it started with the job's progress", async () => {
    const { api, sent } = client({ jobs: [job(9)] });
    const { getByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("library-scan-button")).not.toBeDisabled());
    fireEvent.press(getByTestId("library-scan-button"));
    await waitFor(() => expect(getByTestId("library-scan-status")).toHaveTextContent("Scanning · 5 of 10"));
    expect(sent.some((r) => r.url.includes("/scanphotos/"))).toBe(true);
    expect(getByTestId("library-scan-bar")).toBeTruthy();
  });

  it("says why a user without a photo folder cannot scan", async () => {
    const { api } = client({ user: { scan_directory: "" } });
    const { getByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("library-scan-blocked")).toHaveTextContent(/Ask an admin/));
    expect(getByTestId("library-scan-button")).toBeDisabled();
  });

  it("keeps the job buttons off while a job runs", async () => {
    const { api } = client({ busy: true });
    const { getByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("worker-status")).toHaveTextContent("Busy..."));
    expect(getByTestId("library-blocked")).toHaveTextContent("A job is running. Wait until it has finished.");
    expect(getByTestId("library-action-events")).toBeDisabled();
    expect(getByTestId("library-scan-button")).toBeDisabled();
  });

  it("claims nothing about the worker and says why everything is off while offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const { api, sent } = client();
    const { getByTestId, queryByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("library-blocked")).toHaveTextContent("Connect to see and run the jobs of your library."));
    expect(queryByTestId("worker-job")).toBeNull();
    expect(getByTestId("library-scan-button")).toBeDisabled();
    expect(getByTestId("library-action-events")).toBeDisabled();
    expect(sent.some((r) => r.url.includes("/rqavailable/") || r.url.includes("/jobs/"))).toBe(false);
  });

  it("says nothing about the worker while the queue takes jobs, as the web does", async () => {
    const { api } = client();
    const { getByTestId, queryByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("stage-places-run")).not.toBeDisabled());
    expect(queryByTestId("worker-job")).toBeNull();
    expect(queryByTestId("library-blocked")).toBeNull();
  });

  it("shows the job that holds the queue with its progress", async () => {
    const { api } = client({ busy: true, running: { ...job(11), job_type_str: "Generate Thumbnails", progress_current: 3, progress_target: 8 } });
    const { getByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("worker-status")).toHaveTextContent("Running Generate Thumbnails"));
    expect(getByTestId("worker-job")).toHaveTextContent(/3 \/ 8/);
  });

  it("shows a stage's failures and faces without a match, and folds a finished library into one line", async () => {
    const failing = {
      photo_count: 120,
      stages: [
        { key: "thumbnails", remaining: 4, unmatched: 0, running_job: null, last_run: { job_id: "t", finished_at: "2026-12-01T10:00:00Z", failed: true, error_count: 0 } },
        { key: "face_recognition", remaining: 2, unmatched: 3, running_job: null, last_run: { job_id: "f", finished_at: "2026-12-01T10:00:00Z", failed: false, error_count: 5 } },
      ],
    };
    const first = renderWithProviders(<LibraryScreen />, client({ status: failing }).api);
    await waitFor(() => expect(first.getByTestId("stage-thumbnails-status")).toHaveTextContent("4 missing"));
    expect(first.getByTestId("stage-thumbnails-failed")).toHaveTextContent("The last run failed");
    expect(first.getByTestId("stage-face_recognition-failed")).toHaveTextContent("5 failed in the last run");
    expect(first.getByTestId("stage-face_recognition-unmatched")).toHaveTextContent(/^3 face regions have no face match/);
    first.unmount();

    const finished = { photo_count: 120, stages: [{ key: "thumbnails", remaining: 0, unmatched: 0, running_job: null, last_run: null }] };
    const second = renderWithProviders(<LibraryScreen />, client({ status: finished }).api);
    await waitFor(() => expect(second.getByTestId("processing-all-done")).toHaveTextContent(/^All your photos are processed/));
    expect(second.queryByTestId("stage-thumbnails")).toBeNull();
    fireEvent.press(second.getByTestId("processing-show-details"));
    expect(second.getByTestId("stage-thumbnails-status")).toHaveTextContent("Done");
  });

  it("runs a processing stage and a library action", async () => {
    const { api, sent } = client();
    const { getByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("stage-places-run")).not.toBeDisabled());
    fireEvent.press(getByTestId("stage-places-run"));
    await waitFor(() => expect(sent.some((r) => r.url.includes("/processing-status/run/"))).toBe(true));
    fireEvent.press(getByTestId("library-action-events"));
    await waitFor(() => expect(sent.some((r) => r.url.includes("/autoalbumgen/"))).toBe(true));
  });

  it("removes missing photos after asking", async () => {
    const alert = confirmAlerts();
    const { api, sent } = client();
    const { getByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("library-missing-remove")).not.toBeDisabled());
    fireEvent.press(getByTestId("library-missing-remove"));
    expect(alert).toHaveBeenCalled();
    await waitFor(() => expect(sent.some((r) => r.url.includes("/deletemissingphotos"))).toBe(true));
  });

  it("cancels a running job and removes a finished one", async () => {
    confirmAlerts();
    const { api, sent } = client({ jobs: [job(3), job(4, { finished: true })] });
    const { getByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("job-3")).toBeTruthy());
    fireEvent.press(getByTestId("job-3-more"));
    expect(getByTestId("job-options-cancel")).toHaveTextContent("Close");
    fireEvent.press(getByTestId("job-option-cancel"));
    await waitFor(() => expect(sent).toContainEqual({ url: "https://test.local/api/jobs/3/cancel/", method: "POST" }));
    fireEvent.press(getByTestId("job-4-more"));
    fireEvent.press(getByTestId("job-option-remove"));
    await waitFor(() => expect(sent).toContainEqual({ url: "https://test.local/api/jobs/4/", method: "DELETE" }));
  });

  it("keeps the scan the next scan builds on", async () => {
    const { api } = client({ jobs: [job(5, { finished: true, is_scan_baseline: true })] });
    const { getByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("job-5")).toBeTruthy());
    fireEvent.press(getByTestId("job-5-more"));
    expect(getByTestId("job-option-remove")).toBeDisabled();
  });

  it("lets an admin see everyone's jobs", async () => {
    const { api } = client({ user: { is_superuser: true } });
    const { getByTestId } = renderWithProviders(<LibraryScreen />, api);
    await waitFor(() => expect(getByTestId("jobs-everyone")).toBeTruthy());
    const nonAdmin = renderWithProviders(<LibraryScreen />, client().api);
    await waitFor(() => expect(nonAdmin.getByTestId("job-7")).toBeTruthy());
    expect(nonAdmin.queryByTestId("jobs-everyone")).toBeNull();
  });
});
