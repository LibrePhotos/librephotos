import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { SharingScreen } from "./SharingScreen";
import { renderWithDb, makeMockClient, jsonResponse, mockRouter, settleDb } from "@/test/test-utils";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";

jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));
jest.mock("@/sync/run", () => ({ runSync: () => Promise.resolve(null) }));
jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: () => undefined }));

const OWNER = { id: 2, username: "bob", first_name: "Bob", last_name: "R" };
const CARA = { id: 3, username: "cara", first_name: "Cara", last_name: "" };
const SELF = { id: 1, username: "me", first_name: "Me", last_name: "" };

const PIG = (hash: string) => ({
  id: `00000000-0000-4000-8000-0000000000${hash.length.toString().padStart(2, "0")}`,
  image_hash: hash,
  aspectRatio: 1,
});

const ALBUM = {
  id: 7,
  title: "Trip",
  cover_photo: null,
  photo_count: 3,
  owner: OWNER,
  shared_to: [SELF],
  created_on: "2024-01-01",
  favorited: false,
};

type Sent = { path: string; body: unknown };

const NAMES_FROM_OWNER = { id: 9, owner: OWNER, recipient: SELF, everyone: null, groups: null, created_at: "2026-12-21T08:00:00Z" };

function client(sent: Sent[] = [], byMe = [{ user_id: 2, user: OWNER, photo: PIG("byme1") }], onlyNames = false) {
  return makeMockClient(async (url, init) => {
    const path = url.replace(/^.*?\/api/, "");
    if ((init?.method ?? "GET") !== "GET") sent.push({ path, body: JSON.parse(String(init?.body ?? "null")) });
    if (path.startsWith("/name-shares/")) {
      return jsonResponse({ count: onlyNames ? 1 : 0, next: null, previous: null, results: onlyNames ? [NAMES_FROM_OWNER] : [] });
    }
    if (onlyNames && (path.startsWith("/albums/") || path.startsWith("/photos/shared/"))) return jsonResponse({ results: [] });
    if (path.startsWith("/photos/shared/fromme/")) return jsonResponse({ results: byMe });
    if (path.startsWith("/photos/shared/tome/people/")) {
      return jsonResponse({ results: [{ id: 4, name: "Ana", owner: OWNER, photo_count: 2, face_url: "/media/faces/4.jpg" }] });
    }
    if (path.startsWith("/photos/shared/tome/places/")) {
      return jsonResponse({ results: [{ title: "Rome", photo_count: 3, cover_photos: [{ image_hash: "h-rome", video: true }] }] });
    }
    if (path.startsWith("/photos/shared/tome/things/")) return jsonResponse({ results: [] });
    if (path.startsWith("/photos/shared/tome/")) return jsonResponse({ results: [PIG("withme1")] });
    if (path.startsWith("/albums/user/shared/fromme/")) return jsonResponse({ results: [ALBUM] });
    if (path.startsWith("/albums/user/shared/tome/")) return jsonResponse({ results: [ALBUM] });
    if (path.startsWith("/photosedit/share/")) return jsonResponse({ status: true, count: 1 });
    return jsonResponse({}, 404);
  });
}

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

describe("SharingScreen", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    useSettingsStore.setState({ serverUrl: "https://demo.local" });
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
  });

  it("renders shared-by-me photos and albums, and toggles to with-me", async () => {
    const { getByTestId } = await renderWithDb(<SharingScreen />, t.db, client());

    await waitFor(() => {
      expect(getByTestId("shared-album-7")).toBeTruthy();
      expect(getByTestId("sharing-grid")).toBeTruthy();
    });

    fireEvent.press(getByTestId("sharing-tab-withMe"));

    await settleDb();
    await waitFor(() => expect(getByTestId("shared-album-7")).toBeTruthy());
  });

  it("never says nothing is shared while an album is, and names its photos and recipients", async () => {
    const { getByTestId, queryByText } = await renderWithDb(<SharingScreen />, t.db, client([], []));

    await waitFor(() => expect(getByTestId("shared-album-7-subtitle")).toHaveTextContent("3 photos · Me"));
    expect(queryByText("You haven't shared anything yet")).toBeNull();
  });

  it("shows names shared with me instead of saying nothing is shared", async () => {
    const { getByTestId, queryByText } = await renderWithDb(<SharingScreen />, t.db, client([], [], true));
    fireEvent.press(getByTestId("sharing-tab-withMe"));
    await waitFor(() => expect(getByTestId("sharing-names")).toHaveTextContent("Bob R", { exact: false }));
    expect(queryByText("Nothing has been shared with you")).toBeNull();
  });

  it("opens public links and library sharing", async () => {
    const { getByTestId } = await renderWithDb(<SharingScreen />, t.db, client());
    await waitFor(() => expect(getByTestId("sharing-links")).toBeTruthy());
    fireEvent.press(getByTestId("sharing-links"));
    expect(mockRouter().push).toHaveBeenCalledWith("/sharing/links");
    fireEvent.press(getByTestId("sharing-library"));
    expect(mockRouter().push).toHaveBeenCalledWith("/sharing/library");
  });

  it("shows the people and places shared with me and opens one", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<SharingScreen />, t.db, client());
    fireEvent.press(getByTestId("sharing-tab-withMe"));
    await waitFor(() => expect(getByTestId("shared-people-4")).toBeTruthy());
    expect(getByTestId("shared-places-Rome")).toBeTruthy();
    expect(getByTestId("shared-places-Rome-cover").props.source).toMatchObject({
      uri: "https://demo.local/media/thumbnails_big/h-rome",
    });
    expect(queryByTestId("shared-things")).toBeNull();
    fireEvent.press(getByTestId("shared-places-Rome"));
    expect(mockRouter().push).toHaveBeenCalledWith({
      pathname: "/sharing/group",
      params: { kind: "places", id: "Rome", title: "Rome" },
    });
  });

  it("stops sharing selected photos with their one recipient after asking", async () => {
    const sent: Sent[] = [];
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<SharingScreen />, t.db, client(sent));
    const tile = `tile-${PIG("byme1").id}`;
    await waitFor(() => expect(getByTestId(tile)).toBeTruthy());
    fireEvent(getByTestId(tile), "longPress");
    fireEvent.press(getByTestId("action-more"));
    fireEvent.press(getByTestId("action-unshare"));
    expect(alert).toHaveBeenCalledWith("Stop sharing?", "Bob R will no longer see this photo.", expect.any(Array));
    const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
    act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
    await waitFor(() =>
      expect(sent).toEqual([{ path: "/photosedit/share/", body: { image_hashes: ["byme1"], val_shared: false, target_user_id: 2 } }])
    );
  });

  it("asks whom to stop sharing with when a photo has several recipients", async () => {
    const sent: Sent[] = [];
    const rows = [
      { user_id: 2, user: OWNER, photo: PIG("byme1") },
      { user_id: 3, user: CARA, photo: PIG("byme1") },
    ];
    const { getByTestId } = await renderWithDb(<SharingScreen />, t.db, client(sent, rows));
    const tile = `tile-${PIG("byme1").id}`;
    await waitFor(() => expect(getByTestId(tile)).toBeTruthy());
    fireEvent(getByTestId(tile), "longPress");
    fireEvent.press(getByTestId("action-more"));
    fireEvent.press(getByTestId("action-unshare"));
    fireEvent.press(getByTestId("unshare-recipients-everyone"));
    await waitFor(() =>
      expect(sent).toEqual([
        { path: "/photosedit/share/", body: { image_hashes: ["byme1"], val_shared: false, target_user_id: 2 } },
        { path: "/photosedit/share/", body: { image_hashes: ["byme1"], val_shared: false, target_user_id: 3 } },
      ])
    );
  });
});
