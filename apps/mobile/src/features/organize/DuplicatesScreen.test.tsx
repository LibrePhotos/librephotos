import { fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb } from "@/test/test-utils";
import { DuplicatesScreen } from "./DuplicatesScreen";

jest.mock("@/sync/run", () => ({ runSync: jest.fn(async () => null) }));

type Sent = { call: string; body: unknown };

const photo = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  image_hash: `h-${id}`,
  thumbnail_url: null,
  thumbnail_big_url: null,
  width: 1000,
  height: 800,
  size: 2_000_000,
  exif_timestamp: "2024-05-01T10:00:00Z",
  camera: "Pixel 8",
  file_path: `/photos/${id}.jpg`,
  file_type: "image/jpeg",
  is_kept: null,
  ...over,
});

const group = (id: string, status: string) => ({
  id,
  duplicate_type: "exact_copy",
  duplicate_type_display: "Exact copy",
  review_status: status,
  review_status_display: status,
  photo_count: 2,
  potential_savings: 2_000_000,
  similarity_score: null,
  created_at: "2024-05-02T10:00:00Z",
});

function server(sent: Sent[], options: { alreadyRunning?: boolean; groups?: string[]; grows?: boolean } = {}): ApiClient {
  const groups = options.groups ?? ["g1", "g2"];
  let detailReads = 0;
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api\//, "/api/");
    if (method !== "GET") sent.push({ call: `${method} ${path}`, body: JSON.parse(String(init?.body ?? "null")) });
    if (path.startsWith("/api/duplicates/detect")) {
      if (options.alreadyRunning) {
        return jsonResponse({ errors: [{ field: "detail", message: "Running", code: "job_already_running", job_id: "j" }] }, 409);
      }
      return jsonResponse({ status: "queued", message: "queued", options: {}, job_id: "j" });
    }
    if (/\/resolve$/.test(path)) return jsonResponse({ status: "resolved", kept_photo: "a", trashed_count: 1 });
    if (/\/dismiss$/.test(path)) return jsonResponse({ status: "dismissed" });
    if (/\/revert$/.test(path)) return jsonResponse({ status: "reverted", restored_count: 1 });
    if (path.startsWith("/api/duplicates?")) {
      const status = new URL(url).searchParams.get("status") ?? "pending";
      const results = status === "pending" ? groups.map((id) => ({ ...group(id, "pending"), kept_photo: null, preview_photos: [] })) : [];
      return jsonResponse({ count: results.length, next: null, previous: null, results });
    }
    const detail = /\/api\/duplicates\/(\w+)$/.exec(path);
    if (detail) {
      detailReads += 1;
      const extra = options.grows && detailReads > 1 ? [photo(`${detail[1]}c`)] : [];
      return jsonResponse({
        ...group(detail[1], "pending"),
        updated_at: "2024-05-02T10:00:00Z",
        kept_photo_hash: null,
        suggested_photo_hash: null,
        photos: [photo(`${detail[1]}a`, { width: 4000, height: 3000 }), photo(`${detail[1]}b`), ...extra],
      });
    }
    return jsonResponse({}, 404);
  });
}

describe("DuplicatesScreen", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
  });
  afterEach(() => t.close());

  const toasts = () => useToastStore.getState().toasts.map((toast) => toast.message);

  it("keeps the largest photo of a group, moves on to the next and undoes it", async () => {
    const sent: Sent[] = [];
    const screen = await renderWithDb(<DuplicatesScreen />, t.db, server(sent));
    await waitFor(() => expect(screen.getByTestId("duplicate-card-g1")).toBeTruthy());
    expect(screen.getByTestId("duplicates-progress").props.children).toBe("1 of 2");
    await waitFor(() => expect(screen.getAllByTestId("duplicate-resolve")[0]).toBeEnabled());

    fireEvent.press(screen.getAllByTestId("duplicate-resolve")[0]);
    await waitFor(() => expect(sent).toEqual([{ call: "POST /api/duplicates/g1/resolve", body: { keep_photo_id: "g1a", trash_others: true } }]));
    await waitFor(() => expect(screen.queryByTestId("duplicate-card-g1")).toBeNull());
    expect(screen.getAllByTestId("duplicate-resolve")[0]).toBeDisabled();
    await waitFor(() => expect(screen.getAllByTestId("duplicate-resolve")[0]).toBeEnabled(), { timeout: 3000 });
    expect(screen.getByTestId("duplicates-outcome")).toHaveTextContent(/^Kept one photo and moved 1 other to the trash\.Undo$/);

    fireEvent.press(screen.getByTestId("duplicates-undo"));
    await waitFor(() => expect(sent.at(-1)).toEqual({ call: "POST /api/duplicates/g1/revert", body: {} }));
    await waitFor(() => expect(screen.getByTestId("duplicate-card-g1")).toBeTruthy());
  });

  it("picks another photo to keep and marks a group as not duplicates", async () => {
    const sent: Sent[] = [];
    const screen = await renderWithDb(<DuplicatesScreen />, t.db, server(sent, { groups: ["g1"] }));
    await waitFor(() => expect(screen.getByTestId("duplicate-photo-g1b")).toBeTruthy());
    fireEvent.press(screen.getByTestId("duplicate-photo-g1b"));
    expect(screen.getByTestId("duplicate-photo-g1b")).toBeChecked();

    fireEvent.press(screen.getByTestId("duplicate-dismiss"));
    await waitFor(() => expect(sent).toEqual([{ call: "POST /api/duplicates/g1/dismiss", body: {} }]));
    await waitFor(() => expect(screen.getByTestId("duplicates-outcome")).toHaveTextContent("Marked as not duplicates."));
    expect(screen.queryByTestId("duplicates-undo")).toBeNull();
  });

  it("does not resolve a group that changed since it was shown", async () => {
    const sent: Sent[] = [];
    const screen = await renderWithDb(<DuplicatesScreen />, t.db, server(sent, { groups: ["g1"], grows: true }));
    await waitFor(() => expect(screen.getByTestId("duplicate-resolve")).toBeEnabled());
    fireEvent.press(screen.getByTestId("duplicate-resolve"));
    await waitFor(() =>
      expect(toasts()).toContain("This group changed since it was shown. Check it again before you keep a photo.")
    );
    expect(sent).toEqual([]);
    await waitFor(() => expect(screen.getByTestId("duplicate-photo-g1c")).toBeTruthy());
  });

  it("starts finding duplicates and says when it is already running", async () => {
    const sent: Sent[] = [];
    const screen = await renderWithDb(<DuplicatesScreen />, t.db, server(sent, { groups: [] }));
    await waitFor(() => expect(screen.getByTestId("duplicates-empty")).toBeTruthy());
    fireEvent.press(screen.getByTestId("duplicates-empty-action"));
    await waitFor(() => expect(toasts()).toContain("Looking for duplicates. Refresh in a moment to review them."));
    expect(sent.map((s) => s.call)).toEqual(["POST /api/duplicates/detect"]);
  });

  it("says when finding duplicates is already running", async () => {
    const screen = await renderWithDb(<DuplicatesScreen />, t.db, server([], { alreadyRunning: true }));
    fireEvent.press(screen.getByTestId("duplicates-menu-button"));
    fireEvent.press(screen.getByTestId("duplicates-detect"));
    await waitFor(() => expect(toasts()).toContain("Already running"));
  });

  it("says that reviewing needs a connection while offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const screen = await renderWithDb(<DuplicatesScreen />, t.db, server([]));
    expect(screen.getByTestId("duplicates-offline")).toBeTruthy();
  });
});
