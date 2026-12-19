import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import { NamedAlbumsListScreen } from "./NamedAlbumsListScreen";
import { OnlineAlbumDetailScreen } from "./OnlineAlbumDetailScreen";

jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));
jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: () => undefined }));
const mockRunSync = jest.fn<Promise<null>, [unknown, { userId: number | null; reason: string }]>();
jest.mock("@/sync/run", () => ({
  runSync: (db: unknown, opts: { userId: number | null; reason: string }) => mockRunSync(db, opts),
}));

const router = mockRouter();
const PHOTO_A = "00000000-0000-4000-8000-00000000000a";

type Sent = { url: string; method: string; body: unknown };

function calls(sent: Sent[]): { call: string; body: unknown }[] {
  return sent.map((s) => ({ call: `${s.method} ${s.url.replace(/^.*?\/api\//, "/api/")}`, body: s.body }));
}

const GROUPED = [{ date: "2024-01-01", location: null, items: [{ id: PHOTO_A, image_hash: "hash-a", aspectRatio: 1 }] }];

function server(sent: Sent[] = []): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") sent.push({ url, method, body: JSON.parse(String(init?.body ?? "null")) });
    if (url.includes("/tags/5/merge/")) return jsonResponse({ id: 5, name: "sunset", photo_count: 4 });
    if (url.includes("/tags/5/") && method === "PATCH") return jsonResponse({ id: 5, name: "dusk", photo_count: 3 });
    if (url.includes("/tags/5/") && method === "DELETE") return new Response(null, { status: 204 });
    if (url.includes("/tags/5/")) return jsonResponse({ results: { id: 5, name: "sunset", grouped_photos: GROUPED } });
    if (url.includes("/albums/thing/9/")) return jsonResponse({ results: { id: 9, title: "Dog", grouped_photos: GROUPED } });
    return jsonResponse({}, 404);
  });
}

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

function confirmLastAlert(alert: AlertSpy) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
}

describe("Tags, things and places", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    mockRunSync.mockClear();
    router.back.mockClear();
    await t.db.run(
      sql`INSERT INTO tag_album (id, title, photo_count, cover_hashes) VALUES (5, 'sunset', 3, NULL), (6, 'Beach', 1, NULL)`
    );
    await t.db.run(
      sql`INSERT INTO thing_album (id, title, photo_count, cover_hashes) VALUES (9, 'Dog', 8, NULL), (10, 'cat', 2, NULL)`
    );
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
  });

  const renderTag = async (sent: Sent[]) => {
    const utils = await renderWithDb(<OnlineAlbumDetailScreen kind="tag" id="5" />, t.db, server(sent));
    await act(async () => {});
    return utils;
  };

  it("renames the tag from its page", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderTag(sent);
    fireEvent.press(getByTestId("tag-menu-button"));
    fireEvent.press(getByTestId("tag-menu-rename"));
    await waitFor(() => expect(getByTestId("tag-rename-prompt-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("tag-rename-prompt-input"), "dusk");
    fireEvent.press(getByTestId("tag-rename-prompt-submit"));
    await waitFor(() => expect(calls(sent)).toEqual([{ call: "PATCH /api/tags/5/", body: { name: "dusk" } }]));
    await waitFor(() => expect(useToastStore.getState().toasts.map((x) => x.message)).toContain("Tag renamed"));
    expect(mockRunSync).toHaveBeenCalledWith(t.db, { userId: 1, reason: "manual" });
  });

  it("merges another tag into this one after asking", async () => {
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const sent: Sent[] = [];
    const { getByTestId, queryByTestId } = await renderTag(sent);
    fireEvent.press(getByTestId("tag-menu-button"));
    fireEvent.press(getByTestId("tag-menu-merge"));
    await waitFor(() => expect(getByTestId("tag-merge-6")).toBeTruthy());
    expect(queryByTestId("tag-merge-5")).toBeNull();
    fireEvent.press(getByTestId("tag-merge-6"));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith("Merge “Beach” into “sunset”?", expect.any(String), expect.any(Array))
    );
    expect(sent).toEqual([]);
    confirmLastAlert(alert);
    await waitFor(() => expect(calls(sent)).toEqual([{ call: "POST /api/tags/5/merge/", body: { tag: 6 } }]));
  });

  it("deletes the tag after asking, then leaves the page", async () => {
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const sent: Sent[] = [];
    const { getByTestId } = await renderTag(sent);
    fireEvent.press(getByTestId("tag-menu-button"));
    fireEvent.press(getByTestId("tag-menu-delete"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Delete “sunset”?", expect.any(String), expect.any(Array)));
    confirmLastAlert(alert);
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(calls(sent)).toEqual([{ call: "DELETE /api/tags/5/", body: null }]);
  });

  it("keeps the tag actions off while offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId } = await renderTag([]);
    fireEvent.press(getByTestId("tag-menu-button"));
    await settleDb();
    for (const key of ["rename", "merge", "delete"]) {
      expect(getByTestId(`tag-menu-${key}`).props.accessibilityState).toMatchObject({ disabled: true });
    }
  });

  it("opens a tag's menu on long-press in the tags list", async () => {
    const { getByTestId } = await renderWithDb(<NamedAlbumsListScreen kind="tag" />, t.db, server());
    await act(async () => {});
    fireEvent(getByTestId("album-5"), "longPress");
    await waitFor(() => expect(getByTestId("tag-menu-rename")).toBeTruthy());
  });

  it("sorts the things list by name", async () => {
    const { getByTestId, getAllByTestId } = await renderWithDb(<NamedAlbumsListScreen kind="thing" />, t.db, server());
    await act(async () => {});
    const order = () => getAllByTestId(/^album-\d+$/).map((el: { props: { testID?: string } }) => el.props.testID);
    expect(order()).toEqual(["album-9", "album-10"]);
    fireEvent.press(getByTestId("albums-sort-button"));
    fireEvent.press(getByTestId("albums-sort-sheet-name"));
    await settleDb();
    expect(order()).toEqual(["album-10", "album-9"]);
  });

  it("selects photos in a thing album with a long-press", async () => {
    const { getByTestId } = await renderWithDb(<OnlineAlbumDetailScreen kind="thing" id="9" />, t.db, server());
    await waitFor(() => expect(getByTestId(`tile-${PHOTO_A}`)).toBeTruthy());
    fireEvent(getByTestId(`tile-${PHOTO_A}`), "longPress");
    await settleDb();
    expect(getByTestId("selection-action-bar")).toBeTruthy();
    expect(getByTestId("selection-count")).toBeTruthy();
  });
});
