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
});
