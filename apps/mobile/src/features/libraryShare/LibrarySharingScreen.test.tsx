import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb } from "@/test/test-utils";
import { LibrarySharingScreen } from "./LibrarySharingScreen";
import { SharedLibraryScreen } from "./SharedLibraryScreen";

jest.mock("@/sync/run", () => ({ runSync: () => Promise.resolve(null) }));
jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));

const ME = { id: 1, username: "me", first_name: "Me", last_name: "" };
const BEN = { id: 2, username: "ben", first_name: "Ben", last_name: "" };
const CARA = { id: 3, username: "cara", first_name: "Cara", last_name: "" };
const PHOTO = "00000000-0000-4000-8000-0000000000b1";

type Sent = { method: string; path: string; body: unknown };

function share(id: number, owner: typeof ME, recipient: typeof ME, location = false) {
  return {
    id,
    owner,
    recipient,
    show_in_timeline: false,
    share_location: location,
    share_faces: false,
    share_camera_info: false,
    share_captions: false,
    share_originals: false,
    created_at: "2026-10-03T08:00:00Z",
    photo_count: 12,
  };
}

function server(sent: Sent[], seen: string[] = []): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api/, "");
    seen.push(path);
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    if (method !== "GET") sent.push({ method, path, body });
    if (path.startsWith("/user/")) {
      return jsonResponse([ME, BEN, CARA].map((u) => ({ ...u, public_photo_count: 0, public_photo_samples: [] })));
    }
    if (path === "/library-shares/" && method === "GET") {
      return jsonResponse({ results: [share(10, ME, BEN, true), share(11, CARA, ME)] });
    }
    if (path === "/library-shares/" && method === "POST") return jsonResponse(share(12, ME, CARA), 201);
    if (path.startsWith("/library-shares/") && method === "PATCH") return jsonResponse(share(10, ME, BEN, true));
    if (path.startsWith("/library-shares/") && method === "DELETE") return new Response(null, { status: 204 });
    if (path.startsWith("/days/?")) {
      return jsonResponse({ results: [{ id: 20240501, date: "2024-05-01", location: "", numberOfItems: 1 }] });
    }
    if (path.startsWith("/days/20240501/photos/")) {
      return jsonResponse({ items: [{ id: PHOTO, image_hash: "hash-b", aspectRatio: 1 }], next: null });
    }
    return jsonResponse({}, 404);
  });
}

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

function pressDestructive(alert: AlertSpy) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
}

describe("Library sharing", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    useSettingsStore.setState({ serverUrl: "https://demo.local" });
    globalThis.__mockNetworkConnected = true;
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
  });

  it("lists who has my library and whose libraries I have", async () => {
    const { getByTestId } = await renderWithDb(<LibrarySharingScreen />, t.db, server([]));
    await waitFor(() => expect(getByTestId("library-recipient-2")).toHaveTextContent(/Location/));
    expect(getByTestId("library-owner-3")).toHaveTextContent(/Cara's library/);
    fireEvent.press(getByTestId("library-owner-3"));
    expect(mockRouter().push).toHaveBeenCalledWith({ pathname: "/sharing/library/[userId]", params: { userId: "3" } });
  });

  it("shares my library with a new person", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<LibrarySharingScreen />, t.db, server(sent));
    await waitFor(() => expect(getByTestId("library-share-add")).toBeTruthy());
    fireEvent.press(getByTestId("library-share-add"));
    await waitFor(() => expect(getByTestId("user-pick-3")).toBeTruthy());
    fireEvent.press(getByTestId("user-pick-3"));
    await waitFor(() => expect(sent).toEqual([{ method: "POST", path: "/library-shares/", body: { recipient_id: 3 } }]));
  });

  it("changes what a recipient sees and stops sharing after asking", async () => {
    const sent: Sent[] = [];
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<LibrarySharingScreen />, t.db, server(sent));
    await waitFor(() => expect(getByTestId("library-recipient-2")).toBeTruthy());
    fireEvent.press(getByTestId("library-recipient-2"));
    fireEvent(getByTestId("library-switch-share_faces"), "valueChange", true);
    await waitFor(() =>
      expect(sent).toEqual([{ method: "PATCH", path: "/library-shares/10/", body: { share_faces: true } }])
    );
    fireEvent.press(getByTestId("library-share-stop"));
    pressDestructive(alert);
    await waitFor(() => expect(sent.at(-1)).toEqual({ method: "DELETE", path: "/library-shares/10/", body: null }));
  });

  it("leaves a library shared with me after asking", async () => {
    const sent: Sent[] = [];
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<LibrarySharingScreen />, t.db, server(sent));
    await waitFor(() => expect(getByTestId("library-leave-3")).toBeTruthy());
    fireEvent.press(getByTestId("library-leave-3"));
    pressDestructive(alert);
    await waitFor(() => expect(sent).toEqual([{ method: "DELETE", path: "/library-shares/11/", body: null }]));
  });

  it("browses a library shared with me", async () => {
    const seen: string[] = [];
    const { getByTestId } = await renderWithDb(<SharedLibraryScreen ownerId={3} />, t.db, server([], seen));
    await waitFor(() => expect(seen).toContain("/days/20240501/photos/?library=3&limit=100"));
    expect(seen).toContain("/days/?library=3");
    await waitFor(() => expect(getByTestId("shared-library-grid")).toBeTruthy());
  });

  it("says it needs a connection while offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const seen: string[] = [];
    const { getByTestId, queryByTestId } = await renderWithDb(<SharedLibraryScreen ownerId={3} />, t.db, server([], seen));
    await waitFor(() => expect(getByTestId("shared-library-grid-offline")).toBeTruthy());
    expect(queryByTestId("shared-library-gone")).toBeNull();
    expect(seen.filter((path) => path.startsWith("/days/"))).toEqual([]);
  });

  it("says so when the library is not shared with me", async () => {
    const { getByTestId } = await renderWithDb(<SharedLibraryScreen ownerId={2} />, t.db, server([]));
    await waitFor(() => expect(getByTestId("shared-library-gone")).toBeTruthy());
  });
});
