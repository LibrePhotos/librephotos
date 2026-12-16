import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { autoAlbumPhotos } from "@librephotos/local-db";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import { AlbumDetailScreen } from "./AlbumDetailScreen";
import { EventsListScreen } from "./EventsListScreen";

jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));
jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: () => undefined }));
const mockRunSync = jest.fn<Promise<null>, [unknown, { userId: number | null; reason: string }]>();
jest.mock("@/sync/run", () => ({
  runSync: (db: unknown, opts: { userId: number | null; reason: string }) => mockRunSync(db, opts),
}));

const router = mockRouter();
const D = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
const PHOTO_A = "00000000-0000-4000-8000-00000000000a";
const PHOTO_B = "00000000-0000-4000-8000-00000000000b";

type Sent = { url: string; method: string; body: unknown };

function calls(sent: Sent[]): { call: string; body: unknown }[] {
  return sent.map((s) => ({ call: `${s.method} ${s.url.replace(/^.*?\/api\//, "/api/")}`, body: s.body }));
}

function server(sent: Sent[], { alreadyRunning = false } = {}): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") sent.push({ url, method, body: JSON.parse(String(init?.body ?? "null")) });
    if (url.includes("/autoalbumgen/") && alreadyRunning) {
      return jsonResponse(
        { errors: [{ field: "detail", message: "Already running.", code: "job_already_running", job_id: "job-0" }] },
        409
      );
    }
    if (url.includes("/autoalbumgen/")) return jsonResponse({ status: true, job_id: "job-1" });
    if (url.includes("/albums/auto/5/") && method === "PATCH") return jsonResponse({ id: 5, cover_photo: PHOTO_B });
    if (url.includes("/albums/auto/5/") && method === "DELETE") return new Response(null, { status: 204 });
    return jsonResponse({}, 404);
  });
}

function confirmLastAlert(alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
}

describe("Events", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    mockRunSync.mockClear();
    router.back.mockClear();
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: PHOTO_A, imageHash: "h-a", timestamp: D(2024, 3, 2) }),
      remotePhoto({ id: PHOTO_B, imageHash: "h-b", timestamp: D(2024, 3, 3) }),
    ]);
    await t.db.run(
      sql`INSERT INTO auto_album (id, title, timestamp, photo_count, cover_hash) VALUES
          (5, 'Zoo day', ${D(2024, 3, 2)}, 2, 'h-a'), (6, 'alps trip', ${D(2023, 1, 1)}, 9, NULL)`
    );
    await t.db.run(sql`INSERT INTO auto_album_photo (album_id, photo_id, ordering) VALUES (5, ${PHOTO_A}, 0), (5, ${PHOTO_B}, 1)`);
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
  });

  const order = (getAllByTestId: (id: RegExp) => { props: { testID?: string } }[]) =>
    getAllByTestId(/^album-\d+$/).map((el) => el.props.testID);

  it("sorts the list and regenerates events from its menu", async () => {
    const sent: Sent[] = [];
    const { getByTestId, getAllByTestId } = await renderWithDb(<EventsListScreen />, t.db, server(sent));
    await act(async () => {});
    expect(order(getAllByTestId)).toEqual(["album-5", "album-6"]);

    fireEvent.press(getByTestId("albums-sort-button"));
    fireEvent.press(getByTestId("albums-sort-sheet-name"));
    await settleDb();
    expect(order(getAllByTestId)).toEqual(["album-6", "album-5"]);

    fireEvent.press(getByTestId("events-menu-button"));
    fireEvent.press(getByTestId("events-menu-regenerate"));
    await waitFor(() => expect(calls(sent)).toEqual([{ call: "POST /api/autoalbumgen/", body: {} }]));
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((x) => x.message)).toContain(
        "Generating events. New ones show up after the next sync."
      )
    );
  });

  it("says when generating events is already running", async () => {
    const { getByTestId } = await renderWithDb(<EventsListScreen />, t.db, server([], { alreadyRunning: true }));
    await act(async () => {});
    fireEvent.press(getByTestId("events-menu-button"));
    fireEvent.press(getByTestId("events-menu-regenerate"));
    await waitFor(() => expect(useToastStore.getState().toasts.map((x) => x.message)).toContain("Already running"));
    expect(useToastStore.getState().toasts.map((x) => x.message)).not.toContain(
      "Generating events. New ones show up after the next sync."
    );
  });

  const renderEvent = async (sent: Sent[]) => {
    const utils = await renderWithDb(
      <AlbumDetailScreen title="Event" queryKey={["album-photos", "auto", 5]} query={(db) => autoAlbumPhotos(db, 5)} album={{ id: 5, kind: "auto" }} />,
      t.db,
      server(sent)
    );
    await act(async () => {});
    return utils;
  };

  it("shows the event's title and date from the mirror", async () => {
    const { getByTestId } = await renderEvent([]);
    expect(getByTestId("album-detail-title").props.children).toBe("Zoo day");
    expect(getByTestId("album-detail-title-subtitle").props.children).toContain("2024");
  });

  it("sets the event's cover from its photos", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderEvent(sent);
    fireEvent.press(getByTestId("album-menu-button"));
    fireEvent.press(getByTestId("event-menu-cover"));
    await waitFor(() => expect(getByTestId(`album-cover-option-${PHOTO_B}`)).toBeTruthy());
    fireEvent.press(getByTestId(`album-cover-option-${PHOTO_B}`));
    await waitFor(() =>
      expect(calls(sent)).toEqual([{ call: "PATCH /api/albums/auto/5/", body: { cover_photo: PHOTO_B } }])
    );
    await waitFor(() => expect(mockRunSync).toHaveBeenCalledWith(t.db, { userId: 1, reason: "manual" }));
    expect(useToastStore.getState().toasts.map((x) => x.message)).toContain("Cover updated");
  });

  it("marks the automatic cover as chosen while the event shows its first photo", async () => {
    const { getByTestId } = await renderEvent([]);
    fireEvent.press(getByTestId("album-menu-button"));
    fireEvent.press(getByTestId("event-menu-cover"));
    await waitFor(() => expect(getByTestId("album-cover-automatic").props.accessibilityState).toMatchObject({ selected: true }));
    expect(getByTestId(`album-cover-option-${PHOTO_A}`).props.accessibilityState).toMatchObject({ selected: false });
  });

  it("marks a picked cover as chosen", async () => {
    await t.db.run(sql`UPDATE auto_album SET cover_hash = 'h-b' WHERE id = 5`);
    const { getByTestId } = await renderEvent([]);
    fireEvent.press(getByTestId("album-menu-button"));
    fireEvent.press(getByTestId("event-menu-cover"));
    await waitFor(() => expect(getByTestId(`album-cover-option-${PHOTO_B}`).props.accessibilityState).toMatchObject({ selected: true }));
    expect(getByTestId("album-cover-automatic").props.accessibilityState).toMatchObject({ selected: false });
  });

  it("deletes the event after asking, then leaves the page", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const sent: Sent[] = [];
    const { getByTestId } = await renderEvent(sent);
    fireEvent.press(getByTestId("album-menu-button"));
    fireEvent.press(getByTestId("event-menu-delete"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Delete “Zoo day”?", expect.any(String), expect.any(Array)));
    expect(sent).toEqual([]);
    confirmLastAlert(alert);
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(calls(sent)).toEqual([{ call: "DELETE /api/albums/auto/5/", body: null }]);
    expect(useToastStore.getState().toasts.map((x) => x.message)).toContain("Event deleted");
  });

  it("keeps the event actions off while offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId } = await renderEvent([]);
    fireEvent.press(getByTestId("album-menu-button"));
    await settleDb();
    expect(getByTestId("event-menu-cover").props.accessibilityState).toMatchObject({ disabled: true });
    expect(getByTestId("event-menu-delete").props.accessibilityState).toMatchObject({ disabled: true });
  });
});
