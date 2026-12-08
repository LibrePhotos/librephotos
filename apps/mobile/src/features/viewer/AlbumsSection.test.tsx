import { waitFor } from "@testing-library/react-native";
import type { PhotoAlbumRow } from "@librephotos/local-db";
import { useAuthStore } from "@/stores/auth";
import { jsonResponse, makeMockClient, renderWithProviders } from "@/test/test-utils";
import { AlbumsSection } from "./InfoSections";

const album = (id: number, kind: "user" | "auto", ownerId: number | null): PhotoAlbumRow => ({
  id,
  title: `Album ${id}`,
  kind,
  photo_count: 1,
  cover_hash: null,
  owner_id: ownerId,
});

describe("AlbumsSection", () => {
  it("offers Remove only for user albums you own", () => {
    useAuthStore.setState({ userId: 1 });
    const { getByTestId, queryByTestId } = renderWithProviders(
      <AlbumsSection
        albums={[album(1, "user", 1), album(2, "user", 2), album(3, "user", null), album(4, "auto", null)]}
        onOpenAlbum={() => undefined}
        onAddToAlbum={() => undefined}
        onRemoveFromAlbum={() => undefined}
      />,
      makeMockClient(async () => jsonResponse({}, 404))
    );
    expect(getByTestId("viewer-album-remove-1")).toBeTruthy();
    expect(queryByTestId("viewer-album-remove-2")).toBeNull();
    expect(getByTestId("viewer-album-remove-3")).toBeTruthy();
    expect(queryByTestId("viewer-album-remove-4")).toBeNull();
  });

  it("hides Remove for your album while it is locked", async () => {
    useAuthStore.setState({ userId: 1 });
    const owner = { id: 1, username: "alice", first_name: "Alice", last_name: "" };
    const card = (id: number, locked: boolean) => ({
      id,
      title: `Album ${id}`,
      cover_photo: null,
      photo_count: 1,
      owner,
      shared_to: [],
      created_on: "2026-09-01T08:00:00Z",
      favorited: false,
      locked,
    });
    const client = makeMockClient(async (url) =>
      url.includes("/albums/user/list/")
        ? jsonResponse({ count: 2, next: null, previous: null, results: [card(1, false), card(5, true)] })
        : jsonResponse({}, 404)
    );
    const { getByTestId, queryByTestId } = renderWithProviders(
      <AlbumsSection
        albums={[album(1, "user", 1), album(5, "user", 1)]}
        onOpenAlbum={() => undefined}
        onAddToAlbum={() => undefined}
        onRemoveFromAlbum={() => undefined}
      />,
      client
    );
    await waitFor(() => expect(queryByTestId("viewer-album-remove-5")).toBeNull());
    expect(getByTestId("viewer-album-remove-1")).toBeTruthy();
  });
});
