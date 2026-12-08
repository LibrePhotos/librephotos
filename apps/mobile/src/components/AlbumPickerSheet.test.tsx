import { fireEvent, waitFor } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { jsonResponse, makeMockClient, renderWithDb } from "@/test/test-utils";
import { AlbumPickerSheet } from "./AlbumPickerSheet";

const OWNER = { id: 1, username: "alice", first_name: "Alice", last_name: "" };

const card = (id: number, locked: boolean) => ({
  id,
  title: `Album ${id}`,
  cover_photo: null,
  photo_count: 0,
  owner: OWNER,
  shared_to: [],
  created_on: "2026-09-01T08:00:00Z",
  favorited: false,
  locked,
});

describe("AlbumPickerSheet", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await t.db.run(sql`INSERT INTO user_album (id, title, owner_id, photo_count) VALUES (1, 'Open', 1, 0), (2, 'Locked', 1, 0)`);
  });
  afterEach(() => t.close());

  it("disables a locked album and still picks the others", async () => {
    const client = makeMockClient(async (url) =>
      url.includes("/albums/user/list/")
        ? jsonResponse({ count: 2, next: null, previous: null, results: [card(1, false), card(2, true)] })
        : jsonResponse({}, 404)
    );
    const onPick = jest.fn<void, [{ id: number; title: string }]>();
    const { getByTestId } = await renderWithDb(
      <AlbumPickerSheet visible onPick={onPick} onCreate={() => undefined} onCancel={() => undefined} />,
      t.db,
      client
    );
    await waitFor(() => expect(getByTestId("album-pick-locked-2")).toBeTruthy());
    expect(getByTestId("album-pick-2").props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(getByTestId("album-pick-2"));
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.press(getByTestId("album-pick-1"));
    expect(onPick).toHaveBeenCalledWith({ id: 1, title: "Open" });
  });
});
