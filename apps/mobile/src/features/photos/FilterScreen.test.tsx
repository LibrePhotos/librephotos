import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { upsertUserAlbums } from "@librephotos/local-db";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import type * as ApiClientModule from "@librephotos/api-client";
import { FilterScreen } from "./FilterScreen";

const mockRunSync = jest.fn<Promise<null>, [unknown, { userId: number | null; reason: string }]>();
jest.mock("@/sync/run", () => ({
  runSync: (db: unknown, opts: { userId: number | null; reason: string }) => mockRunSync(db, opts),
}));
jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));
jest.mock("@librephotos/api-client", () => {
  const actual = jest.requireActual<typeof ApiClientModule>("@librephotos/api-client");
  return {
    ...actual,
    pollUntil: async <T,>(check: () => Promise<T>, opts: { isDone: (answer: T) => boolean }) => {
      const answer = await check();
      if (!opts.isDone(answer)) throw new Error("not done");
      return answer;
    },
  };
});

mockRouter();

function messages(): string[] {
  return useToastStore.getState().toasts.map((toast) => toast.message);
}

describe("FilterScreen library views", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    useSettingsStore.setState({ serverUrl: "https://test.local" });
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    mockRunSync.mockReset();
    mockRunSync.mockResolvedValue(null);
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
    globalThis.__mockNetworkConnected = true;
  });

  it("lists own photos without a location, with a star on favorites", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "fav", isFavorite: true, rating: 5 }),
      remotePhoto({ id: "plain" }),
      remotePhoto({ id: "placed", latitude: 1, longitude: 2 }),
      remotePhoto({ id: "theirs", ownerId: 2 }),
    ]);
    const { getByTestId, queryByTestId } = await renderWithDb(
      <FilterScreen filter="nolocation" title="Without location" />,
      t.db
    );
    await settleDb();
    expect(getByTestId("tile-fav")).toBeTruthy();
    expect(getByTestId("tile-plain")).toBeTruthy();
    expect(queryByTestId("tile-placed")).toBeNull();
    expect(queryByTestId("tile-theirs")).toBeNull();
    expect(getByTestId("favorite-badge-fav")).toBeTruthy();
    expect(queryByTestId("favorite-badge-plain")).toBeNull();
  });

  it("lists photos in none of your albums", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "inAlbum" }), remotePhoto({ id: "loose" })]);
    await upsertUserAlbums(t.db, [
      {
        id: 1,
        title: "Trip",
        ownerId: 1,
        shared: false,
        favorited: false,
        coverHash: null,
        photoCount: 1,
        createdOn: null,
        lastModified: null,
        photoIds: ["inAlbum"],
      },
    ]);
    const { getByTestId, queryByTestId } = await renderWithDb(
      <FilterScreen filter="noalbum" title="Not in an album" />,
      t.db
    );
    await settleDb();
    expect(getByTestId("tile-loose")).toBeTruthy();
    expect(queryByTestId("tile-inAlbum")).toBeNull();
    expect(queryByTestId("trash-empty")).toBeNull();
  });

  it("restores everything in the trash through the outbox after asking", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "t1", inTrashcan: true }),
      remotePhoto({ id: "t2", inTrashcan: true }),
    ]);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<FilterScreen filter="deleted" title="Trash" />, t.db);
    await settleDb();
    fireEvent.press(getByTestId("trash-restore-all"));
    const [title, , buttons] = alert.mock.calls[0] ?? [];
    expect(title).toBe("Restore 2 items?");
    const confirm = (buttons ?? []).find((b: AlertButton) => b.style !== "cancel");
    await act(async () => confirm?.onPress?.());
    await settleDb();

    expect(await t.db.all(sql`SELECT id FROM remote_photo WHERE in_trashcan = 1`)).toEqual([]);
    const rows = await t.db.all<{ kind: string }>(sql`SELECT kind FROM outbox`);
    expect(rows.map((r) => r.kind)).toEqual(["trash"]);
  });

  it("empties the trash on the server after asking, then syncs once it is empty", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "t1", inTrashcan: true })]);
    const sent: string[] = [];
    const client = makeMockClient(async (url, init) => {
      sent.push(`${init?.method ?? "GET"} ${url}`);
      if (init?.method === "POST") return jsonResponse({ status: true, job_id: "j1" }, 202);
      return jsonResponse({ count: 0 });
    });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<FilterScreen filter="deleted" title="Trash" />, t.db, client);
    await settleDb();
    fireEvent.press(getByTestId("trash-empty"));
    const [title, message, buttons] = alert.mock.calls[0] ?? [];
    expect(title).toBe("Empty the trash?");
    expect(message).toContain("1 item and its file");
    expect(sent).toEqual([]);
    const confirm = (buttons ?? []).find((b: AlertButton) => b.style === "destructive");
    await act(async () => confirm?.onPress?.());
    await waitFor(() => expect(messages()).toContain("Emptying the trash…"));
    await waitFor(() => expect(mockRunSync).toHaveBeenCalledWith(t.db, { userId: 1, reason: "manual" }));
    expect(messages()).toContain("The trash is empty");
    expect(sent).toEqual([
      "POST https://test.local/api/photosedit/empty-trash/",
      "GET https://test.local/api/photosedit/empty-trash/",
    ]);
  });

  it("says Empty trash needs a connection while offline", async () => {
    globalThis.__mockNetworkConnected = false;
    await seedRemotePhotos(t.db, [remotePhoto({ id: "t1", inTrashcan: true })]);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<FilterScreen filter="deleted" title="Trash" />, t.db);
    await act(async () => {});
    await settleDb();
    fireEvent.press(getByTestId("trash-empty"));
    expect(alert).not.toHaveBeenCalled();
    expect(messages().length).toBe(1);
  });
});
