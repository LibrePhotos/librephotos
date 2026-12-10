import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb } from "@/test/test-utils";
import { StackScreen } from "./StackScreen";
import { StacksScreen } from "./StacksScreen";

type Sent = { call: string; body: unknown };

const router = mockRouter();

const stackPhoto = (hash: string, primary: boolean) => ({
  id: `id-${hash}`,
  image_hash: hash,
  thumbnail_url: null,
  thumbnail_big_url: null,
  width: 4000,
  height: 3000,
  size: 3_000_000,
  exif_timestamp: null,
  camera: null,
  file_path: null,
  file_type: null,
  is_primary: primary,
});

function server(sent: Sent[], options: { lastTwo?: boolean; alreadyRunning?: boolean } = {}): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api\//, "/api/");
    if (method !== "GET") sent.push({ call: `${method} ${path}`, body: JSON.parse(String(init?.body ?? "null")) });
    if (path.startsWith("/api/stacks/detect/")) {
      if (options.alreadyRunning) {
        return jsonResponse({ errors: [{ field: "detail", message: "Running", code: "job_already_running", job_id: "j" }] }, 409);
      }
      return jsonResponse({ status: "queued", message: "queued", options: {}, job_id: "j" });
    }
    if (path.endsWith("/primary/")) return jsonResponse({ status: "updated", primary_photo_hash: "h2" });
    if (path.endsWith("/remove/")) {
      return jsonResponse(options.lastTwo ? { status: "deleted", removed_count: 1 } : { status: "updated", removed_count: 1, total_count: 2 });
    }
    if (path === "/api/stacks/s1/" && method === "DELETE") return jsonResponse({ status: "deleted", unlinked_count: 3 });
    if (path === "/api/stacks/s1/") {
      return jsonResponse({
        id: "s1",
        stack_type: "burst",
        stack_type_display: "Burst",
        photo_count: 3,
        sequence_start: null,
        sequence_end: null,
        created_at: "2024-05-01T10:00:00Z",
        updated_at: "2024-05-01T10:00:00Z",
        primary_photo_hash: "h1",
        photos: [stackPhoto("h1", true), stackPhoto("h2", false), stackPhoto("h3", false)],
      });
    }
    if (path.startsWith("/api/stacks?")) {
      return jsonResponse({
        count: 1,
        next: null,
        previous: null,
        results: [
          {
            id: "s1",
            stack_type: "manual",
            stack_type_display: "Manual",
            photo_count: 3,
            sequence_start: null,
            sequence_end: null,
            created_at: "2024-05-01T10:00:00Z",
            primary_photo: { image_hash: "h1", thumbnail_url: null },
            preview_photos: [{ image_hash: "h1", thumbnail_url: null }],
          },
        ],
      });
    }
    return jsonResponse({}, 404);
  });
}

describe("Stacks", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    useToastStore.setState({ toasts: [] });
    router.push.mockClear();
    router.back.mockClear();
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
  });

  const toasts = () => useToastStore.getState().toasts.map((toast) => toast.message);

  it("lists stacks, opens one and finds stacks", async () => {
    const sent: Sent[] = [];
    const screen = await renderWithDb(<StacksScreen />, t.db, server(sent));
    await waitFor(() => expect(screen.getByTestId("stack-row-s1")).toHaveTextContent(/Stack3 photos/));
    fireEvent.press(screen.getByTestId("stack-row-s1"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/albums/stacks/[id]", params: { id: "s1" } });

    fireEvent.press(screen.getByTestId("stacks-menu-button"));
    fireEvent.press(screen.getByTestId("stacks-detect"));
    await waitFor(() => expect(toasts()).toContain("Looking for bursts. New stacks show up in a moment."));
    expect(sent).toEqual([{ call: "POST /api/stacks/detect/", body: {} }]);
  });

  it("says when finding stacks is already running", async () => {
    const screen = await renderWithDb(<StacksScreen />, t.db, server([], { alreadyRunning: true }));
    fireEvent.press(screen.getByTestId("stacks-menu-button"));
    fireEvent.press(screen.getByTestId("stacks-detect"));
    await waitFor(() => expect(toasts()).toContain("Already running"));
  });

  it("makes a photo the cover and takes one out of the stack", async () => {
    const sent: Sent[] = [];
    const screen = await renderWithDb(<StackScreen stackId="s1" />, t.db, server(sent));
    await waitFor(() => expect(screen.getByTestId("stack-photo-h2")).toBeTruthy());
    expect(screen.getByTestId("stack-title")).toHaveTextContent("Burst");

    fireEvent.press(screen.getByTestId("stack-photo-h2"));
    fireEvent.press(screen.getByTestId("stack-photo-cover"));
    await waitFor(() => expect(sent).toEqual([{ call: "POST /api/stacks/s1/primary/", body: { photo_hash: "h2" } }]));
    await waitFor(() => expect(toasts()).toContain("Cover changed"));

    fireEvent.press(screen.getByTestId("stack-photo-h3"));
    fireEvent.press(screen.getByTestId("stack-photo-remove"));
    await waitFor(() => expect(sent.at(-1)).toEqual({ call: "POST /api/stacks/s1/remove/", body: { photo_hashes: ["h3"] } }));
    await waitFor(() => expect(toasts()).toContain("Removed from the stack"));
    expect(router.back).not.toHaveBeenCalled();
  });

  it("leaves a stack that is gone after its second-to-last photo is removed", async () => {
    const screen = await renderWithDb(<StackScreen stackId="s1" />, t.db, server([], { lastTwo: true }));
    await waitFor(() => expect(screen.getByTestId("stack-photo-h2")).toBeTruthy());
    fireEvent.press(screen.getByTestId("stack-photo-h2"));
    fireEvent.press(screen.getByTestId("stack-photo-remove"));
    await waitFor(() => expect(toasts()).toContain("Removed; the stack had one photo left, so it is gone"));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it("unstacks after asking", async () => {
    const alert = jest.spyOn(Alert, "alert");
    const sent: Sent[] = [];
    const screen = await renderWithDb(<StackScreen stackId="s1" />, t.db, server(sent));
    await waitFor(() => expect(screen.getByTestId("stack-photo-h2")).toBeTruthy());
    fireEvent.press(screen.getByTestId("stack-menu-button"));
    fireEvent.press(screen.getByTestId("stack-unstack"));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
    act(() => buttons.find((button) => button.style === "destructive")?.onPress?.());
    await waitFor(() => expect(sent).toEqual([{ call: "DELETE /api/stacks/s1/", body: null }]));
    await waitFor(() => expect(toasts()).toContain("Unstacked"));
  });

  it("says that stacks need a connection while offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const list = await renderWithDb(<StacksScreen />, t.db, server([]));
    expect(list.getByTestId("stacks-offline")).toBeTruthy();
  });
});
