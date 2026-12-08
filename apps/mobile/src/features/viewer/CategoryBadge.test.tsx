import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { Photo } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb, settleDb } from "@/test/test-utils";
import { CategoryBadge, photoCategory } from "./CategoryBadge";

const mockRunSync = jest.fn<Promise<null>, [unknown, { userId: number | null; reason: string }]>();
jest.mock("@/sync/run", () => ({
  runSync: (db: unknown, opts: { userId: number | null; reason: string }) => mockRunSync(db, opts),
}));

function detail(over: Record<string, unknown> = {}): Photo {
  return Photo.parse({
    id: "11111111-1111-4111-8111-111111111111",
    camera: null,
    exif_gps_lat: null,
    exif_gps_lon: null,
    exif_timestamp: null,
    search_captions: null,
    search_location: null,
    captions_json: null,
    big_thumbnail_url: "",
    small_square_thumbnail_url: "",
    geolocation_json: null,
    people: [],
    image_hash: "hashA",
    image_path: [],
    rating: 0,
    hidden: false,
    public: false,
    in_trashcan: false,
    removed: false,
    size: 1,
    shared_to: [],
    similar_photos: [],
    video: false,
    owner: { id: 1, username: "u", first_name: "", last_name: "" },
    shutter_speed: null,
    height: null,
    width: null,
    fstop: null,
    iso: null,
    focal_length: null,
    focalLength35Equivalent: null,
    subjectDistance: null,
    digitalZoomRatio: null,
    lens: null,
    embedded_media: [],
    ...over,
  });
}

describe("photoCategory", () => {
  it("reads a screenshot first, then a document, else a photo", () => {
    expect(photoCategory({ is_screenshot: true, is_document: true })).toBe("screenshot");
    expect(photoCategory({ is_document: true })).toBe("document");
    expect(photoCategory({})).toBe("photo");
  });
});

describe("CategoryBadge", () => {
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
    globalThis.__mockNetworkConnected = true;
  });

  it("shows what the photo is and changes it on the server", async () => {
    const sent: { url: string; body: unknown }[] = [];
    const client = makeMockClient(async (url, init) => {
      if (init?.method === "POST") {
        sent.push({ url, body: JSON.parse(String(init.body)) });
        return jsonResponse({ status: true, count: 1 });
      }
      return jsonResponse({}, 404);
    });
    const { getByTestId } = await renderWithDb(<CategoryBadge detail={detail({ is_document: true })} />, t.db, client);
    await act(async () => {});
    expect(getByTestId("viewer-category-label")).toHaveTextContent("Document");
    fireEvent.press(getByTestId("viewer-category"));
    await settleDb();
    fireEvent.press(getByTestId("viewer-category-screenshot"));
    await settleDb();

    expect(getByTestId("viewer-category-label")).toHaveTextContent("Screenshot");
    await waitFor(() => expect(mockRunSync).toHaveBeenCalledWith(t.db, { userId: 1, reason: "manual" }));
    expect(sent).toEqual([
      {
        url: "https://test.local/api/photosedit/category/",
        body: { image_hashes: ["hashA"], category: "screenshot" },
      },
    ]);
  });

  it("goes back and says so when the server refuses", async () => {
    const client = makeMockClient(async () => jsonResponse({ detail: "no" }, 500));
    const { getByTestId } = await renderWithDb(<CategoryBadge detail={detail()} />, t.db, client);
    await act(async () => {});
    fireEvent.press(getByTestId("viewer-category"));
    await settleDb();
    fireEvent.press(getByTestId("viewer-category-document"));
    await settleDb();
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((toast) => toast.message)).toContain(
        "Could not save the change. Check your connection and try again."
      )
    );
    expect(getByTestId("viewer-category-label")).toHaveTextContent("Photo");
  });

  it("is not offered on another user's photo or a plain video", async () => {
    const theirs = await renderWithDb(
      <CategoryBadge detail={detail({ owner: { id: 2, username: "o", first_name: "", last_name: "" } })} />,
      t.db
    );
    expect(theirs.queryByTestId("viewer-category")).toBeNull();
    theirs.unmount();
    const video = await renderWithDb(<CategoryBadge detail={detail({ video: true })} />, t.db);
    expect(video.queryByTestId("viewer-category")).toBeNull();
  });

  it("cannot be changed offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId } = await renderWithDb(<CategoryBadge detail={detail()} />, t.db);
    await act(async () => {});
    await settleDb();
    expect(getByTestId("viewer-category").props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true })
    );
  });
});
