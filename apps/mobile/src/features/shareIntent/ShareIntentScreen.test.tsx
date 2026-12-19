import { fireEvent, waitFor } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { ShareIntentScreen, parseSharedItems } from "./ShareIntentScreen";
import { renderWithDb, settleDb } from "@/test/test-utils";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { defined } from "@/test/defined";

jest.mock("@/sync/run", () => ({ runSync: jest.fn<void, unknown[]>() }));

function setParams(items: unknown[]) {
  globalThis.__mockSearchParams = { items: JSON.stringify(items) };
}

describe("parseSharedItems", () => {
  it("parses a JSON array of shared items and skips invalid entries", () => {
    const out = parseSharedItems(JSON.stringify([{ uri: "content://a" }, { name: "no-uri" }]));
    expect(out).toHaveLength(1);
    expect(defined(out[0]).uri).toBe("content://a");
  });
  it("returns [] for missing/garbage input", () => {
    expect(parseSharedItems(undefined)).toEqual([]);
    expect(parseSharedItems("not json")).toEqual([]);
  });
});

describe("ShareIntentScreen", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
  });
  afterEach(() => {
    t.close();
    globalThis.__mockSearchParams = undefined;
  });

  it("renders shared thumbnails and enqueues them as one-off uploads", async () => {
    setParams([{ uri: "content://a", name: "a.jpg" }, { uri: "content://b" }]);
    const { getByTestId } = await renderWithDb(<ShareIntentScreen />, t.db);

    await waitFor(() => expect(getByTestId("share-upload")).toBeTruthy());
    fireEvent.press(getByTestId("share-upload"));
    await settleDb();

    const count = await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM upload_queue WHERE state = 'pending'`);
    expect(count.c).toBe(2);
    expect(useToastStore.getState().toasts.at(-1)?.level).toBe("info");
  });

  it("remembers the album the uploads go into", async () => {
    await t.db.run(
      sql`INSERT INTO user_album (id, title, owner_id, shared, favorited, cover_hash, photo_count, created_on, last_modified)
          VALUES (7, 'Trip', 1, 0, 0, NULL, 0, 0, 0), (-1, 'Not yet on the server', 1, 0, 0, NULL, 0, 0, 0)`
    );
    setParams([{ uri: "content://a", name: "a.jpg" }]);
    const screen = await renderWithDb(<ShareIntentScreen />, t.db);

    fireEvent.press(await screen.findByTestId("share-album"));
    await waitFor(() => expect(screen.getByTestId("album-pick-7")).toBeTruthy());
    expect(screen.queryByTestId("album-pick--1")).toBeNull();
    fireEvent.press(screen.getByTestId("album-pick-7"));
    expect(screen.getByTestId("share-album-choice").props.children).toBe("Trip");
    fireEvent.press(screen.getByTestId("share-upload"));
    await settleDb();

    const filing = await t.db.get<{ value: string }>(
      sql`SELECT value FROM app_meta WHERE key LIKE 'share_album_filing:%'`
    );
    expect(JSON.parse(filing.value)).toMatchObject({ albumId: 7, title: "Trip", assetIds: ["shared:content://a:0"] });
  });

  it("uploads only to the library once the album is cleared", async () => {
    setParams([{ uri: "content://a" }]);
    const screen = await renderWithDb(<ShareIntentScreen />, t.db);

    fireEvent.press(await screen.findByTestId("share-album"));
    fireEvent.press(await screen.findByTestId("album-picker-new"));
    fireEvent.changeText(await screen.findByTestId("new-album-prompt-input"), "Party");
    fireEvent.press(screen.getByTestId("new-album-prompt-submit"));
    await waitFor(() => expect(screen.getByTestId("share-album-clear")).toBeTruthy());
    fireEvent.press(screen.getByTestId("share-album-clear"));
    fireEvent.press(screen.getByTestId("share-upload"));
    await settleDb();

    const count = await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM app_meta WHERE key LIKE 'share_album_filing:%'`);
    expect(count.c).toBe(0);
  });

  it("shows an empty state when nothing was shared", async () => {
    setParams([]);
    const { getByTestId } = await renderWithDb(<ShareIntentScreen />, t.db);
    await waitFor(() => expect(getByTestId("share-empty")).toBeTruthy());
  });
});
