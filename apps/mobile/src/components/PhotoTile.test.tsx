import { PhotoTile, showsFavorite, tileBadge, type GridItem } from "./PhotoTile";
import { renderWithDb } from "@/test/test-utils";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";

function item(over: Partial<GridItem>): GridItem {
  return {
    key: "k1",
    photoId: null,
    imageHash: "h1",
    type: "image",
    dominantColor: null,
    localUri: "ph://k1",
    ...over,
  };
}

describe("tileBadge", () => {
  it("shows the hourglass while the server processes an uploaded photo (#2740)", () => {
    expect(tileBadge({ photoId: null, processing: true })).toBe("processing");
  });

  it("shows the upload arrow for a photo only on this phone", () => {
    expect(tileBadge({ photoId: null, processing: false })).toBe("local");
    expect(tileBadge({ photoId: null })).toBe("local");
  });

  it("shows nothing on a server photo", () => {
    expect(tileBadge({ photoId: "p1", processing: true })).toBeNull();
  });
});

describe("showsFavorite", () => {
  it("trusts the mirror's flag when the tile has one", () => {
    expect(showsFavorite({ isFavorite: true }, null)).toBe(true);
    expect(showsFavorite({ isFavorite: false, rating: 5 }, 4)).toBe(false);
  });

  it("compares an online photo's rating with the user's threshold", () => {
    expect(showsFavorite({ rating: 4 }, 4)).toBe(true);
    expect(showsFavorite({ rating: 3 }, 4)).toBe(false);
    expect(showsFavorite({ rating: 0 }, 0)).toBe(false);
    expect(showsFavorite({ rating: 5 }, null)).toBe(false);
  });
});

describe("PhotoTile badges", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  async function render(over: Partial<GridItem>) {
    return await renderWithDb(<PhotoTile item={item(over)} size={100} serverAddress="https://lp.test" headers={{}} />, t.db);
  }

  it("swaps the arrow for a labelled hourglass while the server processes", async () => {
    const { getByTestId, queryByTestId } = await render({ processing: true });
    expect(getByTestId("processing-badge-k1").props.accessibilityLabel).toBe(
      "Uploaded, the server is still processing it"
    );
    expect(queryByTestId("local-badge-k1")).toBeNull();
  });

  it("stars a favorite and leaves other photos bare", async () => {
    const fav = await render({ photoId: "p1", isFavorite: true });
    expect(fav.getByTestId("favorite-badge-k1").props.accessibilityLabel).toBe("Favorite");
    fav.unmount();
    const plain = await render({ photoId: "p1" });
    expect(plain.queryByTestId("favorite-badge-k1")).toBeNull();
  });

  it("marks a photo with a RAW file, but not a video", async () => {
    const raw = await render({ photoId: "p1", isRaw: true });
    expect(raw.getByTestId("raw-badge-k1")).toBeTruthy();
    raw.unmount();
    const video = await render({ photoId: "p1", isRaw: true, type: "video" });
    expect(video.queryByTestId("raw-badge-k1")).toBeNull();
  });

  it("keeps the arrow on a photo that is only on this phone", async () => {
    const { getByTestId, queryByTestId } = await render({});
    expect(getByTestId("local-badge-k1")).toBeTruthy();
    expect(queryByTestId("processing-badge-k1")).toBeNull();
  });
});
