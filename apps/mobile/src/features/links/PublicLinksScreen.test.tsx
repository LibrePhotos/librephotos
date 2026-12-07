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

function server(sent: Sent[], share: Record<string, unknown> = LINK): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api/, "");
    if (method !== "GET") sent.push({ method, path, body: JSON.parse(String(init?.body ?? "null")) });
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

  it("makes a photo link from the viewer and shows it", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<PhotoLinkSheet photoId={PHOTO} onClose={() => undefined} />, t.db, server(sent));
    await waitFor(() => expect(getByTestId("photo-link-url")).toHaveTextContent("https://demo.local/public/p/abc"));
    expect(sent[0]).toEqual({ method: "POST", path: "/photo/share", body: { photo_id: PHOTO, action: "enable" } });
  });
});
