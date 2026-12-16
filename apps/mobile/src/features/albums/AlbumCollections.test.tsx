import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import type { ReactTestInstance } from "react-test-renderer";
import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { userAlbumPhotos } from "@librephotos/local-db";
import type { ApiClient } from "@librephotos/api-client";
import { DEFAULT_USER_ALBUM_SORT } from "@/lib/albumSort";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import { AlbumDetailScreen } from "./AlbumDetailScreen";
import { MyAlbumsScreen } from "./MyAlbumsScreen";

jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));
jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: () => undefined }));
jest.mock("@/sync/run", () => ({ runSync: async () => null }));

type Sent = { call: string; body: unknown };

const OWNER = { id: 1, username: "alice", first_name: "Alice", last_name: "" };
const D = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

function page(results: unknown[]) {
  return jsonResponse({ count: results.length, next: null, previous: null, results });
}

function albumInfo(id: number, title: string, collectionIds: number[]) {
  return {
    id,
    title,
    cover_photo: null,
    photo_count: 0,
    owner: OWNER,
    shared_to: [],
    created_on: "2026-09-01T08:00:00Z",
    favorited: false,
    locked: false,
    collection_ids: collectionIds,
  };
}

function server(sent: Sent[], options: { failPut?: boolean } = {}): ApiClient {
  const collections = [
    { id: 10, name: "Travel" },
    { id: 11, name: "Family" },
  ];
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api\//, "/api/");
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    if (method !== "GET") sent.push({ call: `${method} ${path}`, body });
    if (path.startsWith("/api/albums/user/list/")) {
      return page([albumInfo(1, "Zoo", [10]), albumInfo(2, "Alps", [])]);
    }
    if (path === "/api/albums/collections/" && method === "POST") {
      const name = typeof body === "object" && body !== null && "name" in body ? String(body.name) : "";
      return jsonResponse({ id: 12, name }, 201);
    }
    if (path.startsWith("/api/albums/collections/") && method === "GET") return page(collections);
    if (path === "/api/albums/collections/10/" && method === "PATCH") return jsonResponse({ id: 10, name: "Trips" });
    if (path === "/api/albums/collections/11/" && method === "DELETE") return new Response(null, { status: 204 });
    if (path === "/api/albums/user/1/collections/" && method === "PUT") {
      if (options.failPut) return jsonResponse({ detail: "boom" }, 500);
      const ids = typeof body === "object" && body !== null && "collection_ids" in body ? body.collection_ids : [];
      return jsonResponse({ collection_ids: ids });
    }
    return jsonResponse({}, 404);
  });
}

const router = mockRouter();

async function seed(t: TestDb) {
  await t.db.run(
    sql`INSERT INTO user_album (id, title, owner_id, cover_hash, photo_count, created_on) VALUES
        (1, 'Zoo', 1, NULL, 0, ${D(2024, 5, 1)}),
        (2, 'Alps', 1, NULL, 0, ${D(2023, 1, 1)}),
        (3, 'Theirs', 2, NULL, 0, ${D(2022, 1, 1)})`
  );
}

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

function confirmLastAlert(alert: AlertSpy) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
}

const toasts = () => useToastStore.getState().toasts.map((x) => x.message);

const shownAlbums = (getAllByTestId: (id: RegExp) => { props: { testID?: string } }[]) =>
  getAllByTestId(/^album-\d+$/).map((el) => el.props.testID);

let t: TestDb;
beforeEach(async () => {
  t = createTestDb();
  await seed(t);
  globalThis.__mockNetworkConnected = true;
  useAuthStore.setState({ userId: 1 });
  useToastStore.setState({ toasts: [] });
  useSettingsStore.setState({ albumSort: DEFAULT_USER_ALBUM_SORT });
  router.back.mockClear();
});
afterEach(() => {
  t.close();
  jest.restoreAllMocks();
});

describe("Collections in My Albums", () => {
  const renderList = async (client: ApiClient) => {
    const utils = await renderWithDb(<MyAlbumsScreen />, t.db, client);
    await act(async () => {});
    return utils;
  };

  it("shows each collection with its album count and filters the grid by it", async () => {
    const { getByTestId, getAllByTestId, queryByTestId, getByText } = await renderList(server([]));
    await waitFor(() => expect(getByTestId("album-collection-chip-10")).toBeTruthy());
    expect(getByTestId("album-collection-chip-all").props.accessibilityLabel).toBe("All, 3");
    expect(getByTestId("album-collection-chip-10").props.accessibilityLabel).toBe("Travel, 1");
    expect(getByTestId("album-collection-chip-11").props.accessibilityLabel).toBe("Family, 0");
    expect(getByTestId("album-collection-chip-none").props.accessibilityLabel).toBe("Not in a collection, 2");

    fireEvent.press(getByTestId("album-collection-chip-10"));
    await waitFor(() => expect(shownAlbums(getAllByTestId)).toEqual(["album-1"]));
    expect(getByTestId("album-collection-chip-10").props.accessibilityState).toMatchObject({ selected: true });

    fireEvent.press(getByTestId("album-collection-chip-none"));
    await waitFor(() => expect(shownAlbums(getAllByTestId)).toEqual(["album-2", "album-3"]));

    fireEvent.press(getByTestId("album-collection-chip-11"));
    await waitFor(() => expect(getByText("No albums here")).toBeTruthy());
    expect(queryByTestId("album-1")).toBeNull();

    fireEvent.press(getByTestId("album-collection-chip-all"));
    await waitFor(() => expect(shownAlbums(getAllByTestId)).toEqual(["album-1", "album-2", "album-3"]));
  });

  it("shows no chips while there are no collections", async () => {
    const client = makeMockClient(async (url) =>
      url.includes("/albums/collections/") ? page([]) : url.includes("/albums/user/list/") ? page([]) : jsonResponse({}, 404)
    );
    const { getByTestId, queryByTestId } = await renderList(client);
    await settleDb();
    expect(queryByTestId("album-collection-chips")).toBeNull();
    expect(getByTestId("album-1")).toBeTruthy();
  });

  it("creates a collection from Manage collections", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderList(server(sent));
    fireEvent.press(getByTestId("albums-collections-button"));
    await waitFor(() =>
      expect(getByTestId("manage-collections-new").props.accessibilityState).toMatchObject({ disabled: false })
    );
    expect(getByTestId("manage-collections-collection-10")).toBeTruthy();
    fireEvent.press(getByTestId("manage-collections-new"));
    await waitFor(() => expect(getByTestId("collection-new-prompt-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("collection-new-prompt-input"), "Pets");
    fireEvent.press(getByTestId("collection-new-prompt-submit"));
    await waitFor(() => expect(sent).toEqual([{ call: "POST /api/albums/collections/", body: { name: "Pets" } }]));
    await waitFor(() => expect(toasts()).toContain("Collection Pets created."));
  });

  it("refuses a name the user already has, in any letter case", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderList(server(sent));
    fireEvent.press(getByTestId("albums-collections-button"));
    await waitFor(() =>
      expect(getByTestId("manage-collections-new").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("manage-collections-new"));
    await waitFor(() => expect(getByTestId("collection-new-prompt-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("collection-new-prompt-input"), "travel");
    fireEvent.press(getByTestId("collection-new-prompt-submit"));
    await waitFor(() => expect(toasts()).toContain("Collection travel already exists."));
    expect(sent).toEqual([]);
  });

  it("renames a collection", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderList(server(sent));
    fireEvent.press(getByTestId("albums-collections-button"));
    await waitFor(() => expect(getByTestId("manage-collections-collection-10")).toBeTruthy());
    fireEvent.press(getByTestId("manage-collections-collection-10"));
    await waitFor(() => expect(getByTestId("collection-row-rename")).toBeTruthy());
    fireEvent.press(getByTestId("collection-row-rename"));
    await waitFor(() => expect(getByTestId("collection-rename-prompt-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("collection-rename-prompt-input"), "Trips");
    fireEvent.press(getByTestId("collection-rename-prompt-submit"));
    await waitFor(() =>
      expect(sent).toEqual([{ call: "PATCH /api/albums/collections/10/", body: { name: "Trips" } }])
    );
    await waitFor(() => expect(toasts()).toContain("Travel was renamed to Trips."));
  });

  it("deletes a collection after asking, keeping its albums", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const sent: Sent[] = [];
    const { getByTestId } = await renderList(server(sent));
    fireEvent.press(getByTestId("albums-collections-button"));
    await waitFor(() => expect(getByTestId("manage-collections-collection-11")).toBeTruthy());
    fireEvent.press(getByTestId("manage-collections-collection-11"));
    await waitFor(() => expect(getByTestId("collection-row-delete")).toBeTruthy());
    fireEvent.press(getByTestId("collection-row-delete"));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "Delete the collection Family?",
        "The albums in Family stay in My Albums.",
        expect.any(Array)
      )
    );
    expect(sent).toEqual([]);
    confirmLastAlert(alert);
    await waitFor(() => expect(sent).toEqual([{ call: "DELETE /api/albums/collections/11/", body: null }]));
    await waitFor(() => expect(toasts()).toContain("Collection Family deleted."));
    expect(getByTestId("album-1")).toBeTruthy();
  });

  it("needs a connection to change collections", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId } = await renderList(server([]));
    fireEvent.press(getByTestId("albums-collections-button"));
    await waitFor(() => expect(getByTestId("manage-collections-offline")).toBeTruthy());
    expect(getByTestId("manage-collections-new").props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe("Collections from an album's menu", () => {
  const renderAlbum = async (id: number, client: ApiClient) => {
    const utils = await renderWithDb(
      <AlbumDetailScreen
        title="Album"
        queryKey={["album-photos", "user", id]}
        query={(db) => userAlbumPhotos(db, id)}
        album={{ id, kind: "user" }}
      />,
      t.db,
      client
    );
    await act(async () => {});
    return utils;
  };

  const openSheet = async (getByTestId: (id: string) => ReactTestInstance) => {
    fireEvent.press(getByTestId("album-menu-button"));
    await waitFor(() =>
      expect(getByTestId("album-menu-collections").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("album-menu-collections"));
    await waitFor(() => expect(getByTestId("album-collections-collection-11")).toBeTruthy());
  };

  it("files the album in collections as you tick them", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderAlbum(1, server(sent));
    await openSheet(getByTestId);
    expect(getByTestId("album-collections-collection-10").props.accessibilityState).toMatchObject({ selected: true });
    expect(getByTestId("album-collections-collection-11").props.accessibilityState).toMatchObject({ selected: false });

    fireEvent.press(getByTestId("album-collections-collection-11"));
    await waitFor(() => expect(sent).toHaveLength(1));
    fireEvent.press(getByTestId("album-collections-collection-10"));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([
      { call: "PUT /api/albums/user/1/collections/", body: { collection_ids: [10, 11] } },
      { call: "PUT /api/albums/user/1/collections/", body: { collection_ids: [11] } },
    ]);
    expect(getByTestId("album-collections-collection-10").props.accessibilityState).toMatchObject({ selected: false });
    expect(getByTestId("album-collections-collection-11").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("makes a new collection and files the album in it", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderAlbum(1, server(sent));
    await openSheet(getByTestId);
    fireEvent.press(getByTestId("album-collections-new"));
    await waitFor(() => expect(getByTestId("album-collections-new-prompt-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("album-collections-new-prompt-input"), "Pets");
    fireEvent.press(getByTestId("album-collections-new-prompt-submit"));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([
      { call: "POST /api/albums/collections/", body: { name: "Pets" } },
      { call: "PUT /api/albums/user/1/collections/", body: { collection_ids: [10, 12] } },
    ]);
  });

  it("puts the ticks back when saving fails", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderAlbum(1, server(sent, { failPut: true }));
    await openSheet(getByTestId);
    fireEvent.press(getByTestId("album-collections-collection-11"));
    await waitFor(() => expect(toasts()).toContain("Could not save the album's collections"));
    expect(getByTestId("album-collections-collection-11").props.accessibilityState).toMatchObject({ selected: false });
    expect(getByTestId("album-collections-collection-10").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("is not offered on an album someone else shared with you", async () => {
    const { getByTestId, queryByTestId } = await renderAlbum(3, server([]));
    fireEvent.press(getByTestId("album-menu-button"));
    await settleDb();
    expect(getByTestId("album-menu-leave")).toBeTruthy();
    expect(queryByTestId("album-menu-collections")).toBeNull();
  });

  it("needs a connection", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId, getAllByText } = await renderAlbum(1, server([]));
    fireEvent.press(getByTestId("album-menu-button"));
    await settleDb();
    expect(getByTestId("album-menu-collections").props.accessibilityState).toMatchObject({ disabled: true });
    expect(getAllByText("Needs a connection").length).toBeGreaterThan(0);
  });
});
