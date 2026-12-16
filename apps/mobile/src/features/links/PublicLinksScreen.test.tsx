import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb } from "@/test/test-utils";
import { PhotoLinkSheet } from "./PhotoLinkSheet";
import { PublicLinksScreen } from "./PublicLinksScreen";
import * as Clipboard from "expo-clipboard";

jest.mock("@/sync/run", () => ({ runSync: () => Promise.resolve(null) }));

const OWNER = { id: 1, username: "alice", first_name: "Alice", last_name: "" };
const PHOTO = "00000000-0000-4000-8000-0000000000a1";

type Sent = { method: string; path: string; body: unknown };

const LINK = {
  enabled: true,
  slug: "abc",
  url: "/public/p/abc",
  expires_at: null,
  created_at: "2026-12-01T00:00:00Z",
  photo_id: PHOTO,
  image_hash: "hash-a",
};

const CLOSED = { errors: [{ code: "link_closed", message: "This link was turned off." }] };

function server(sent: Sent[], share: Record<string, unknown> = LINK, closed = false): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api/, "");
    if (method !== "GET") sent.push({ method, path, body: JSON.parse(String(init?.body ?? "null")) });
    if (method !== "GET" && closed) return jsonResponse(CLOSED, 409);
    if (path.startsWith("/albums/user/list/")) {
      return jsonResponse({
        results: [
          { id: 5, title: "Zoo", cover_photo: null, photo_count: 4, owner: OWNER, shared_to: [], created_on: "2026-01-01T00:00:00Z", favorited: false, public: true, public_slug: "zoo" },
          { id: 6, title: "Private", cover_photo: null, photo_count: 1, owner: OWNER, shared_to: [], created_on: "2026-01-01T00:00:00Z", favorited: false, public: false },
        ],
      });
    }
    if (path.startsWith("/photo/share/list")) return jsonResponse({ results: [LINK] });
    if (path.startsWith("/photo/share")) return jsonResponse({ status: true, share });
    return jsonResponse({}, 404);
  });
}

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

function pressDestructive(alert: AlertSpy) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
}

describe("Public links", () => {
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

  it("lists public albums and photo links", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<PublicLinksScreen />, t.db, server([]));
    await waitFor(() => expect(getByTestId("public-album-5")).toBeTruthy());
    expect(queryByTestId("public-album-6")).toBeNull();
    expect(getByTestId(`photo-link-${PHOTO}-url`)).toHaveTextContent("https://demo.local/public/p/abc");
    expect(getByTestId(`photo-link-${PHOTO}`)).toHaveTextContent(/Never expires/);
  });

  it("copies an album's link and stops sharing it from the row's menu", async () => {
    const sent: Sent[] = [];
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<PublicLinksScreen />, t.db, server(sent));
    await waitFor(() => expect(getByTestId("public-album-5-more")).toBeTruthy());
    fireEvent.press(getByTestId("public-album-5-more"));
    fireEvent.press(getByTestId("public-album-menu-copy"));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith("https://demo.local/public/s/zoo"));
    fireEvent.press(getByTestId("public-album-5-more"));
    fireEvent.press(getByTestId("public-album-menu-stop"));
    pressDestructive(alert);
    await waitFor(() => expect(sent.map((request) => request.path)).toEqual(["/useralbum/makepublic"]));
    expect(sent[0]?.body).toMatchObject({ album_id: "5", val_public: false });
  });

  it("shows a still for a shared video, not its clip", async () => {
    const client = makeMockClient(async (url) => {
      const path = url.replace(/^.*?\/api/, "");
      if (path.startsWith("/albums/user/list/")) return jsonResponse({ results: [] });
      if (path.startsWith("/photo/share/list")) return jsonResponse({ results: [{ ...LINK, video: true }] });
      return jsonResponse({}, 404);
    });
    const { getByTestId } = await renderWithDb(<PublicLinksScreen />, t.db, client);
    await waitFor(() => expect(getByTestId(`photo-link-thumb-${PHOTO}`)).toBeTruthy());
    expect(getByTestId(`photo-link-thumb-${PHOTO}`).props.source).toMatchObject({
      uri: "https://demo.local/media/thumbnails_big/hash-a",
    });
  });

  it("revokes a photo link after asking", async () => {
    const sent: Sent[] = [];
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<PublicLinksScreen />, t.db, server(sent, { enabled: false, slug: null, url: null }));
    await waitFor(() => expect(getByTestId(`photo-link-${PHOTO}-revoke`)).toBeTruthy());
    fireEvent.press(getByTestId(`photo-link-${PHOTO}-revoke`));
    pressDestructive(alert);
    await waitFor(() =>
      expect(sent).toEqual([{ method: "POST", path: "/photo/share", body: { photo_id: PHOTO, action: "disable" } }])
    );
  });

  it("sets when a listed link expires, only while it is open", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<PublicLinksScreen />, t.db, server(sent));
    await waitFor(() => expect(getByTestId(`photo-link-${PHOTO}-expiry`)).toBeTruthy());
    fireEvent.press(getByTestId(`photo-link-${PHOTO}-expiry`));
    fireEvent.press(getByTestId(`photo-link-${PHOTO}-expiry-sheet-never`));
    await waitFor(() =>
      expect(sent).toEqual([
        { method: "POST", path: "/photo/share", body: { photo_id: PHOTO, action: "enable", expires_at: null, only_if_open: true } },
      ])
    );
  });

  it("replaces a link only while it is open", async () => {
    const sent: Sent[] = [];
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<PublicLinksScreen />, t.db, server(sent));
    await waitFor(() => expect(getByTestId(`photo-link-${PHOTO}-rotate`)).toBeTruthy());
    fireEvent.press(getByTestId(`photo-link-${PHOTO}-rotate`));
    pressDestructive(alert);
    await waitFor(() =>
      expect(sent).toEqual([{ method: "POST", path: "/photo/share", body: { photo_id: PHOTO, action: "rotate", only_if_open: true } }])
    );
  });

  it("says so when the link was turned off elsewhere", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<PublicLinksScreen />, t.db, server(sent, LINK, true));
    await waitFor(() => expect(getByTestId(`photo-link-${PHOTO}-expiry`)).toBeTruthy());
    fireEvent.press(getByTestId(`photo-link-${PHOTO}-expiry`));
    fireEvent.press(getByTestId(`photo-link-${PHOTO}-expiry-sheet-days-7`));
    await waitFor(() =>
      expect(useToastStore.getState().toasts.at(-1)).toMatchObject({
        level: "error",
        message: "Nothing changed: this link was turned off on another device.",
      })
    );
  });

  it("changes the viewer's link expiry only while it is open, and closes on a link closed elsewhere", async () => {
    const sent: Sent[] = [];
    const onClose = jest.fn<void, []>();
    let closed = false;
    const client = makeMockClient(async (url, init) => {
      const method = init?.method ?? "GET";
      const path = url.replace(/^.*?\/api/, "");
      if (method !== "GET") sent.push({ method, path, body: JSON.parse(String(init?.body ?? "null")) });
      if (closed) return jsonResponse(CLOSED, 409);
      return jsonResponse({ status: true, share: LINK });
    });
    const { getByTestId } = await renderWithDb(<PhotoLinkSheet photoId={PHOTO} onClose={onClose} />, t.db, client);
    await waitFor(() => expect(getByTestId("photo-link-expiry")).toBeTruthy());
    closed = true;
    fireEvent.press(getByTestId("photo-link-expiry"));
    fireEvent.press(getByTestId("photo-link-expiry-sheet-never"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent).toEqual([
      { method: "POST", path: "/photo/share", body: { photo_id: PHOTO, action: "enable" } },
      { method: "POST", path: "/photo/share", body: { photo_id: PHOTO, action: "enable", expires_at: null, only_if_open: true } },
    ]);
  });

  it("makes a photo link from the viewer and shows it", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<PhotoLinkSheet photoId={PHOTO} onClose={() => undefined} />, t.db, server(sent));
    await waitFor(() => expect(getByTestId("photo-link-url")).toHaveTextContent("https://demo.local/public/p/abc"));
    expect(sent[0]).toEqual({ method: "POST", path: "/photo/share", body: { photo_id: PHOTO, action: "enable" } });
  });
});
