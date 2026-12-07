import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { userAlbumPhotos } from "@librephotos/local-db";
import { DEFAULT_USER_ALBUM_SORT } from "@/lib/albumSort";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import type { ApiClient } from "@librephotos/api-client";
import { AlbumDetailScreen } from "./AlbumDetailScreen";
import { MyAlbumsScreen } from "./MyAlbumsScreen";

// The share sheet asks the server who the user is as it mounts; not under test here.
jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));
// Outbox writes would kick a sync against the (closed) test DB; replay is tested elsewhere.
jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: () => undefined }));
const mockRunSync = jest.fn<Promise<null>, [unknown, { userId: number | null; reason: string }]>();
jest.mock("@/sync/run", () => ({
  runSync: (db: unknown, opts: { userId: number | null; reason: string }) => mockRunSync(db, opts),
}));

type Sent = { url: string; method: string; body: unknown };

function calls(sent: Sent[]): { call: string; body: unknown }[] {
  return sent.map((s) => ({ call: `${s.method} ${s.url.replace(/^.*?\/api\//, "/api/")}`, body: s.body }));
}

const OWNER = { id: 1, username: "alice", first_name: "Alice", last_name: "" };

function albumCard(id: number, title: string, flags: { locked: boolean; public: boolean }) {
  return {
    id,
    title,
    cover_photo: null,
    photo_count: 0,
    owner: OWNER,
    shared_to: [],
    created_on: "2026-09-01T08:00:00Z",
    favorited: false,
    ...flags,
  };
}

function albumServer(sent: Sent[] = []): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") sent.push({ url, method, body: JSON.parse(String(init?.body ?? "null")) });
    if (url.includes("/albums/user/list/")) {
      return jsonResponse({
        count: 2,
        next: null,
        previous: null,
        results: [albumCard(1, "Zoo", { locked: false, public: true }), albumCard(2, "Alps", { locked: true, public: false })],
      });
    }
    if (url.includes("/albums/user/edit/1/")) {
      return jsonResponse({ id: 1, title: "Zoo", photos: [], created_on: "2026-09-01T08:00:00Z", favorited: false, locked: true, cover_photo: null });
    }
    if (url.includes("/useralbum/leave/")) return new Response(null, { status: 204 });
    return jsonResponse({}, 404);
  });
}

const router = mockRouter();
const D = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

async function seed(t: TestDb) {
  await seedRemotePhotos(t.db, [
    remotePhoto({ id: "p-old", imageHash: "h-old", timestamp: D(2020, 1, 1) }),
    remotePhoto({ id: "p-new", imageHash: "h-new", timestamp: D(2024, 1, 1) }),
  ]);
  await t.db.run(
    sql`INSERT INTO user_album (id, title, owner_id, cover_hash, photo_count, created_on) VALUES
        (1, 'Zoo', 1, NULL, 2, ${D(2024, 5, 1)}),
        (2, 'Alps', 1, 'h-old', 9, ${D(2023, 1, 1)}),
        (3, 'Theirs', 2, NULL, 0, ${D(2022, 1, 1)})`
  );
  await t.db.run(
    sql`INSERT INTO user_album_photo (album_id, photo_id, ordering) VALUES (1, 'p-old', 0), (1, 'p-new', 1)`
  );
}

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

/** A JSON outbox payload, as data. */
const parsePayload = (payload: string): unknown => JSON.parse(payload);

/** The image a cover `<Image>` shows (its `source.uri`). */
function coverUri(element: { props: { source?: unknown } }): string | null {
  const source = element.props.source;
  if (typeof source === "object" && source !== null && "uri" in source && typeof source.uri === "string") {
    return source.uri;
  }
  return null;
}

/** The destructive button of the last Alert.alert call. */
function confirmLastAlert(alert: AlertSpy) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  const confirm = buttons.find((b) => b.style === "destructive");
  act(() => confirm?.onPress?.());
}

describe("My Albums list", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seed(t);
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    useSettingsStore.setState({ albumSort: DEFAULT_USER_ALBUM_SORT });
  });
  afterEach(async () => {
    t.close();
    jest.restoreAllMocks();
  });

  /** Render, then let the token check settle (it sets state once it answers). */
  const renderList = async (client?: ApiClient) => {
    const utils = await renderWithDb(<MyAlbumsScreen />, t.db, client);
    await act(async () => {});
    return utils;
  };

  const order = (getAllByTestId: (id: RegExp) => { props: { testID?: string } }[]) =>
    getAllByTestId(/^album-\d+$/).map((el) => el.props.testID);

  it("shows the newest photo as the cover of an album without one", async () => {
    const { getByTestId } = await renderList();
    expect(coverUri(getByTestId("album-cover-1"))).toContain("h-new");
    expect(coverUri(getByTestId("album-cover-2"))).toContain("h-old");
  });

  it("sorts from the header menu and remembers the choice", async () => {
    const { getByTestId, getAllByTestId } = await renderList();
    expect(order(getAllByTestId)).toEqual(["album-1", "album-2", "album-3"]);

    fireEvent.press(getByTestId("albums-sort-button"));

    await settleDb();
    expect(getByTestId("albums-sort-sheet-created_desc").props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(getByTestId("albums-sort-sheet-name"));
    await settleDb();

    expect(useSettingsStore.getState().albumSort).toBe("name");
    expect(order(getAllByTestId)).toEqual(["album-2", "album-3", "album-1"]);

    fireEvent.press(getByTestId("albums-sort-button"));

    await settleDb();
    fireEvent.press(getByTestId("albums-sort-sheet-count_desc"));
    await settleDb();
    expect(order(getAllByTestId)).toEqual(["album-2", "album-1", "album-3"]);
  });

  it("deletes your album on long-press after asking", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderList();
    fireEvent(getByTestId("album-1"), "longPress");
    await settleDb();
    expect(alert).toHaveBeenCalledWith("Delete “Zoo”?", expect.any(String), expect.any(Array));
    // Nothing happens before the confirmation.
    expect(await t.db.get(sql`SELECT id FROM user_album WHERE id = 1`)).toEqual({ id: 1 });

    confirmLastAlert(alert);
    expect(await t.db.get(sql`SELECT id FROM user_album WHERE id = 1`)).toBeUndefined();
    expect(await userAlbumPhotos(t.db, 1)).toEqual([]);
    expect(await t.db.all(sql`SELECT kind FROM outbox`)).toEqual([{ kind: "album_delete" }]);
    expect(useToastStore.getState().toasts.map((x) => x.message)).toContain("Album deleted");
  });

  it("badges locked, public and shared albums, and those shared with you apart", async () => {
    await t.db.run(sql`UPDATE user_album SET shared = 1 WHERE id IN (1, 3)`);
    const { getByTestId, queryByTestId } = await renderList(albumServer());
    await waitFor(() => expect(getByTestId("album-badge-locked-2")).toBeTruthy());
    expect(getByTestId("album-badge-public-1")).toBeTruthy();
    expect(getByTestId("album-badge-shared-1")).toBeTruthy();
    expect(queryByTestId("album-badge-sharedWithMe-1")).toBeNull();
    expect(getByTestId("album-badge-sharedWithMe-3")).toBeTruthy();
    expect(queryByTestId("album-badge-shared-3")).toBeNull();
    expect(queryByTestId("album-badge-locked-1")).toBeNull();
    expect(queryByTestId("album-badges-2")).toBeTruthy();
  });

  it("does not offer to delete someone else's album", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderList();
    fireEvent(getByTestId("album-3"), "longPress");
    await settleDb();
    expect(alert).not.toHaveBeenCalled();
  });
});

describe("Album detail menu", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seed(t);
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    router.replace.mockClear();
    router.back.mockClear();
  });
  afterEach(async () => {
    t.close();
    jest.restoreAllMocks();
  });

  /** Render, then let the token and connectivity checks settle (they set state once they answer). */
  const renderAlbum = async (id: number, client?: ApiClient) => {
    const utils = await renderWithDb(
      <AlbumDetailScreen title="Album" queryKey={["album-photos", "user", id]} query={(db) => userAlbumPhotos(db, id)} album={{ id, kind: "user" }} />,
      t.db,
      client
    );
    await act(async () => {});
    return utils;
  };

  it("sets the cover from the picker, and goes back to automatic", async () => {
    const { getByTestId } = await renderAlbum(1);
    fireEvent.press(getByTestId("album-menu-button"));
    await settleDb();
    fireEvent.press(getByTestId("album-menu-cover"));
    await settleDb();
    expect(getByTestId("album-cover-automatic").props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(getByTestId("album-cover-option-p-old"));
    await settleDb();

    expect(await t.db.get(sql`SELECT cover_hash FROM user_album WHERE id = 1`)).toEqual({ cover_hash: "h-old" });
    fireEvent.press(getByTestId("album-menu-button"));
    await settleDb();
    fireEvent.press(getByTestId("album-menu-cover"));
    await settleDb();
    fireEvent.press(getByTestId("album-cover-automatic"));
    await settleDb();
    expect(await t.db.get(sql`SELECT cover_hash FROM user_album WHERE id = 1`)).toEqual({ cover_hash: null });

    const rows = await t.db.all<{ kind: string; payload: string }>(sql`SELECT kind, payload FROM outbox ORDER BY id`);
    expect(rows.map((r) => parsePayload(r.payload))).toEqual([
      { albumId: 1, photoId: "p-old", imageHash: "h-old" },
      { albumId: 1, photoId: null, imageHash: null },
    ]);
  });

  it("deletes the album after asking, then leaves the screen", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderAlbum(1);
    fireEvent.press(getByTestId("album-menu-button"));
    await settleDb();
    fireEvent.press(getByTestId("album-menu-delete"));
    await settleDb();
    confirmLastAlert(alert);
    expect(await t.db.get(sql`SELECT id FROM user_album WHERE id = 1`)).toBeUndefined();
    expect(router.back).toHaveBeenCalled();
  });

  it("offers only Leave on someone else's album, and leaves after asking", async () => {
    globalThis.__mockNetworkConnected = true;
    mockRunSync.mockClear();
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const sent: Sent[] = [];
    const { getByTestId, queryByTestId } = await renderAlbum(3, albumServer(sent));
    fireEvent.press(getByTestId("album-menu-button"));
    await settleDb();
    for (const key of ["rename", "cover", "share", "lock", "delete"]) expect(queryByTestId(`album-menu-${key}`)).toBeNull();
    fireEvent.press(getByTestId("album-menu-leave"));
    await settleDb();
    expect(alert).toHaveBeenCalledWith("Leave “Theirs”?", expect.any(String), expect.any(Array));
    expect(sent).toEqual([]);

    confirmLastAlert(alert);
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(calls(sent)).toEqual([{ call: "POST /api/useralbum/leave/", body: { album_id: "3" } }]);
    expect(mockRunSync).toHaveBeenCalledWith(t.db, { userId: 1, reason: "manual" });
    expect(useToastStore.getState().toasts.map((x) => x.message)).toContain("You left the album");
  });

  it("opens the share sheet from your album's menu", async () => {
    globalThis.__mockNetworkConnected = true;
    const { getByTestId } = await renderAlbum(1, albumServer());
    fireEvent.press(getByTestId("album-menu-button"));
    await waitFor(() =>
      expect(getByTestId("album-menu-share").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("album-menu-share"));
    await waitFor(() => expect(getByTestId("album-share-done")).toBeTruthy());
  });

  it("locks your album from the menu", async () => {
    globalThis.__mockNetworkConnected = true;
    const sent: Sent[] = [];
    const { getByTestId } = await renderAlbum(1, albumServer(sent));
    fireEvent.press(getByTestId("album-menu-button"));
    await waitFor(() =>
      expect(getByTestId("album-menu-lock").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("album-menu-lock"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(calls(sent)).toEqual([{ call: "PATCH /api/albums/user/edit/1/", body: { locked: true } }]);
  });

  it("offers remove-from-album and set-as-cover only in your own album", async () => {
    const own = await renderAlbum(1);
    fireEvent(own.getByTestId("tile-p-old"), "longPress");
    await settleDb();
    expect(own.getByTestId("action-remove-album")).toBeTruthy();
    own.unmount();

    await t.db.run(sql`INSERT INTO user_album_photo (album_id, photo_id, ordering) VALUES (3, 'p-old', 0)`);
    const theirs = await renderAlbum(3);
    fireEvent(theirs.getByTestId("tile-p-old"), "longPress");
    await settleDb();
    expect(theirs.getByTestId("selection-action-bar")).toBeTruthy();
    expect(theirs.queryByTestId("action-remove-album")).toBeNull();
  });

  it("offers no remove-from-album in your album while it is locked", async () => {
    globalThis.__mockNetworkConnected = true;
    await t.db.run(sql`INSERT INTO user_album_photo (album_id, photo_id, ordering) VALUES (2, 'p-old', 0)`);
    const { getByTestId, queryByTestId } = await renderAlbum(2, albumServer());
    fireEvent.press(getByTestId("album-menu-button"));
    await waitFor(() => expect(getByTestId("album-menu-lock")).toHaveTextContent(/Unlock album/));
    fireEvent.press(getByTestId("album-menu-cancel"));
    fireEvent(getByTestId("tile-p-old"), "longPress");
    await settleDb();
    expect(getByTestId("selection-action-bar")).toBeTruthy();
    expect(queryByTestId("action-remove-album")).toBeNull();
  });
});
