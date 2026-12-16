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
import { trashPhotos } from "@/mutations/actions";
import { MAX_ATTEMPTS } from "@/mutations/outbox";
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

const router = mockRouter();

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

  it("says what is missing on an empty screen and offers the Library for screenshots", async () => {
    const { getByTestId, getByText } = await renderWithDb(<FilterScreen filter="screenshots" title="Screenshots" />, t.db);
    await settleDb();
    expect(getByText("No screenshots yet")).toBeTruthy();
    fireEvent.press(getByTestId("filter-empty-action"));
    expect(router.push).toHaveBeenCalledWith("/profile/library");
  });

  it("groups favorites by day under a count", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "a", isFavorite: true, rating: 5, timestamp: Date.UTC(2021, 1, 27, 12) }),
      remotePhoto({ id: "b", isFavorite: true, rating: 5, timestamp: null }),
    ]);
    const { getByTestId, getByText } = await renderWithDb(<FilterScreen filter="favorites" title="Favorites" />, t.db);
    await settleDb();
    expect(getByTestId("filter-title-subtitle")).toHaveTextContent("2 photos");
    expect(getByTestId("filter-timeline")).toBeTruthy();
    expect(getByText("Without timestamp")).toBeTruthy();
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

  function trashServer(result: Record<string, number>, onServer = 3) {
    const sent: string[] = [];
    const job = {
      id: 41,
      job_id: "j1",
      queued_at: "2026-12-07T10:00:00Z",
      started_at: "2026-12-07T10:00:01Z",
      finished_at: "2026-12-07T10:00:02Z",
      finished: true,
      failed: false,
      cancelled: false,
      job_type: 12,
      job_type_str: "Empty Trash",
      started_by: { id: 1, username: "me", first_name: "", last_name: "" },
      progress_current: 1,
      progress_target: 1,
      result,
    };
    const client = makeMockClient(async (url, init) => {
      const method = init?.method ?? "GET";
      sent.push(`${method} ${url.replace("https://test.local/api", "")}`);
      if (method === "POST") return jsonResponse({ status: true, job_id: "j1" }, 202);
      if (url.includes("/jobs/41/")) return jsonResponse(job);
      if (url.includes("/jobs/")) return jsonResponse({ count: 1, next: null, previous: null, results: [job] });
      return jsonResponse({ count: onServer });
    });
    return { client, sent };
  }

  async function confirmEmptyTrash(client: ReturnType<typeof makeMockClient>) {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<FilterScreen filter="deleted" title="Trash" />, t.db, client);
    await settleDb();
    await act(async () => fireEvent.press(getByTestId("trash-empty")));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const [title, message, buttons] = alert.mock.calls[0] ?? [];
    const confirm = (buttons ?? []).find((b: AlertButton) => b.style === "destructive");
    await act(async () => confirm?.onPress?.());
    return { title, message };
  }

  it("asks with the server's trash count, follows the job and reports what it deleted", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "t1", inTrashcan: true })]);
    const { client, sent } = trashServer({ deleted: 3 });
    const { title, message } = await confirmEmptyTrash(client);
    expect(title).toBe("Empty the trash?");
    expect(message).toContain("3 items and their files");
    await waitFor(() => expect(mockRunSync).toHaveBeenCalledWith(t.db, { userId: 1, reason: "manual" }));
    expect(messages()).toEqual(["Emptying the trash…", "3 photos were deleted for good"]);
    expect(sent).toEqual([
      "GET /photosedit/empty-trash/",
      "POST /photosedit/empty-trash/",
      "GET /jobs/?page=1&page_size=100&mine=true",
      "GET /jobs/41/",
    ]);
  });

  it("says which photos stayed in the trash because their drive is not connected", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "t1", inTrashcan: true })]);
    const { client } = trashServer({ deleted: 0, drive_away_count: 2 });
    await confirmEmptyTrash(client);
    await waitFor(() => expect(mockRunSync).toHaveBeenCalled());
    expect(messages()).toEqual([
      "Emptying the trash…",
      "2 photos stay in the trash. The drive with their files is not connected. Plug it in and try again.",
    ]);
  });

  it("does not empty the trash while restored photos wait to be sent", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "t1", inTrashcan: true }),
      remotePhoto({ id: "t2", inTrashcan: true }),
    ]);
    await trashPhotos(t.db, { imageHashes: ["hash-t1"], deleted: false });
    const { client, sent } = trashServer({ deleted: 1 });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<FilterScreen filter="deleted" title="Trash" />, t.db, client);
    await settleDb();
    await act(async () => fireEvent.press(getByTestId("trash-empty")));
    await waitFor(() =>
      expect(messages()).toEqual([
        "Restored photos are still waiting to be sent to the server. Try again once they are sent.",
      ])
    );
    expect(alert).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it("points to Sync status when a trash change could not be sent", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "t1", inTrashcan: true }), remotePhoto({ id: "t2" })]);
    await trashPhotos(t.db, { imageHashes: ["hash-t2"], deleted: true });
    await t.db.run(sql`UPDATE outbox SET state = 'failed', attempts = ${MAX_ATTEMPTS} WHERE true`);
    const { client, sent } = trashServer({ deleted: 1 });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<FilterScreen filter="deleted" title="Trash" />, t.db, client);
    await settleDb();
    await act(async () => fireEvent.press(getByTestId("trash-empty")));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const [title, message, buttons] = alert.mock.calls[0] ?? [];
    expect(title).toBe("Changes couldn't be sent");
    expect(message).toContain("Retry or discard it under Sync status");
    const open = (buttons ?? []).find((b: AlertButton) => b.style !== "cancel");
    act(() => open?.onPress?.());
    expect(router.push).toHaveBeenCalledWith("/profile/sync");
    expect(sent).toEqual([]);
  });

  it("says so when the trash on the server is already empty", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "t1", inTrashcan: true })]);
    const { client, sent } = trashServer({ deleted: 0 }, 0);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<FilterScreen filter="deleted" title="Trash" />, t.db, client);
    await settleDb();
    await act(async () => fireEvent.press(getByTestId("trash-empty")));
    await waitFor(() => expect(messages()).toEqual(["The trash on the server is already empty"]));
    expect(alert).not.toHaveBeenCalled();
    expect(sent).toEqual(["GET /photosedit/empty-trash/"]);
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
