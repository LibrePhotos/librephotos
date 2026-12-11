import { fireEvent, waitFor, type RenderResult } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { PhotoViewerScreen } from "./PhotoViewerScreen";
import { useSettingsStore } from "@/stores/settings";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import {
  createTestDb,
  insertLocalAlbum,
  insertLocalAsset,
  remotePhoto,
  seedRemotePhotos,
  type TestDb,
} from "@librephotos/local-db/testing";
import { getPhotoDetail, putPhotoDetail } from "@librephotos/local-db";
import { captionPhoto } from "@/mutations/actions";
import { deleteOutboxRow } from "@/mutations/outbox";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";
import { notifyOutboxWrite } from "@/sync/triggers";
import { Alert, Dimensions, type AlertButton } from "react-native";
import * as Sharing from "expo-sharing";
import { containedRect } from "./FaceOverlay";
import { useImagePixelSize } from "./useImagePixelSize";

/**
 * An outbox write kicks a real sync run, which keeps touching the database
 * after the test has closed it. Mocking the trigger keeps the assertion — the
 * mutation must still tell the sync engine there is something to push — without
 * dragging the whole engine into a screen test.
 */
jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: jest.fn<void, unknown[]>() }));

/** A server-side edit pulls the edited row into the mirror; the engine itself is not under test here. */
jest.mock("@/sync/run", () => ({ runSync: jest.fn(async () => null) }));

type DownloadResult = { uri: string; status: number; headers: Record<string, string>; mimeType: string | null };
// `mock`-prefixed so jest's hoisted factory may reference it.
const mockDownloadAsync = jest.fn<Promise<DownloadResult>, [url: string, dest: string]>(async (_url, dest) => ({
  uri: dest,
  status: 200,
  headers: {},
  mimeType: "image/jpeg",
}));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  downloadAsync: (url: string, dest: string) => mockDownloadAsync(url, dest),
  moveAsync: jest.fn(async () => {}),
  deleteAsync: jest.fn(async () => {}),
  makeDirectoryAsync: jest.fn(async () => {}),
  getInfoAsync: jest.fn(async () => ({ exists: false })),
}));

/** Press the button of an `Alert.alert` the screen raised, by its label. */
function pressAlertButton(spy: jest.SpyInstance<void, Parameters<typeof Alert.alert>>, label: string) {
  const buttons: AlertButton[] = spy.mock.lastCall?.[2] ?? [];
  const button = buttons.find((b) => b.text === label);
  expect(button).toBeTruthy();
  button?.onPress?.();
}

/** The last outbox row, its payload parsed. */
async function lastOutbox(t: TestDb): Promise<{ kind: string; payload: unknown } | null> {
  const row = await t.db.get<{ kind: string; payload: string } | undefined>(sql`SELECT kind, payload FROM outbox ORDER BY id DESC LIMIT 1`);
  return row ? { kind: row.kind, payload: JSON.parse(row.payload) as unknown } : null;
}

/** The address an image slide asks for. */
function imageUri(utils: Pick<RenderResult, "getByTestId">, testID: string): string {
  const source: unknown = utils.getByTestId(testID).props.source;
  return typeof source === "object" && source !== null && "uri" in source ? String(source.uri) : "";
}

/**
 * The big thumbnail of a 4032x3024 photo at the default BIG_THUMBNAIL_HEIGHT;
 * expo-image decodes it natively, so its loaded size is stubbed here.
 */
jest.mock("./useImagePixelSize", () => ({
  useImagePixelSize: jest.fn(() => ({ width: 1440, height: 1080 })),
}));

const PHOTO_ID = "11111111-1111-4111-8111-111111111111";

const PHOTO_DETAIL = {
  id: PHOTO_ID,
  camera: "Pixel 8",
  exif_gps_lat: 52.52,
  exif_gps_lon: 13.405,
  exif_timestamp: "2024-01-03T10:00:00",
  search_captions: null,
  search_location: "Berlin",
  captions_json: {
    user_caption: "Beach day",
    im2txt: "a person on a beach",
    places365: { attributes: ["sunny"], categories: ["beach"] },
  },
  big_thumbnail_url: "",
  small_square_thumbnail_url: "",
  geolocation_json: null,
  people: [
    {
      name: "Ada",
      type: "person",
      probability: 0.95,
      location: { top: 10, bottom: 60, left: 10, right: 60 },
      face_url: "/media/faces/ada.jpg",
      face_id: 7,
    },
  ],
  image_hash: "hashA",
  image_path: ["/data/photos/2024/IMG_0001.JPG"],
  rating: 4,
  hidden: false,
  public: false,
  in_trashcan: false,
  removed: false,
  size: 2_500_000,
  shared_to: [],
  similar_photos: [{ image_hash: "hashB", type: "image" }],
  video: false,
  owner: { id: 1, username: "u", first_name: "", last_name: "" },
  shutter_speed: "1/250",
  height: 3024,
  width: 4032,
  fstop: 1.8,
  iso: 400,
  focal_length: 24,
  focalLength35Equivalent: 27,
  subjectDistance: null,
  digitalZoomRatio: null,
  lens: "Wide",
  embedded_media: [],
};

/** The client every "we are online and the server answers" test uses. */
function onlineClient() {
  return makeMockClient(async (url) => {
    if (url.includes("/photos/hashA/")) return jsonResponse(PHOTO_DETAIL);
    if (url.includes("/sitesettings")) return jsonResponse({}, 404);
    return jsonResponse({}, 404);
  });
}

/** Open the info sheet through the chrome's info button. */
async function openSheet(utils: Pick<RenderResult, "getByTestId">) {
  fireEvent.press(utils.getByTestId("viewer-info"));
  await settleDb();
}

describe("PhotoViewerScreen", () => {
  let t: TestDb;
  beforeEach(async () => {
    useSettingsStore.setState({ serverUrl: "https://test.local" });
    useAuthStore.setState({ userId: 1 });
    globalThis.__mockSearchParams = { id: "hashA" };
    t = createTestDb();
    await seedRemotePhotos(t.db, [
      remotePhoto({
        id: PHOTO_ID,
        imageHash: "hashA",
        timestamp: Date.UTC(2024, 0, 3),
        searchLocation: "Berlin",
      }),
    ]);
  });
  afterEach(async () => {
    t.close();
    globalThis.__mockSearchParams = undefined;
    globalThis.__mockNetworkConnected = undefined;
  });

  it("opens the pager at the tapped hash from the mirror context", async () => {
    const { getByTestId } = await renderWithDb(<PhotoViewerScreen />, t.db);
    expect(getByTestId("viewer-pager")).toBeTruthy();
    expect(getByTestId("viewer-image-hashA")).toBeTruthy();
  });

  /**
   * Device report: "clicking on a photo to open up a lightbox takes a while.
   * this should be instant." The first frame must not depend on the database at
   * all — the grid hands over the slide it was already drawing.
   */
  describe("first paint", () => {
    it("paints the tapped photo from the route params with an empty mirror", async () => {
      const empty = createTestDb();
      try {
        globalThis.__mockSearchParams = {
          id: "L9",
          su: "ph://L9",
          sl: "L9",
          st: "image",
        };
        const { getByTestId } = await renderWithDb(<PhotoViewerScreen />, empty.db);
        expect(getByTestId("viewer-image-L9").props.source).toEqual({ uri: "ph://L9" });
      } finally {
        empty.close();
      }
    });

    /**
     * The pager used to materialise 500 slides — 500 rows out of a whole-library
     * sort, and 500 filmstrip tiles — before it could show one photo. It now
     * loads a window around the tapped photo and grows it on demand.
     */
    it("loads a window around the tapped photo, not the whole timeline", async () => {
      const many = createTestDb();
      try {
        await seedRemotePhotos(
          many.db,
          Array.from({ length: 200 }, (_, i) =>
            remotePhoto({
              id: `p${String(i).padStart(3, "0")}`,
              imageHash: `wh${i}`,
              timestamp: Date.UTC(2024, 0, 1) + i * 86_400_000,
            })
          )
        );
        globalThis.__mockSearchParams = { id: "wh100" };
        const { getByTestId, queryByTestId } = await renderWithDb(<PhotoViewerScreen />, many.db);

        expect(getByTestId("viewer-filmstrip-p100")).toBeTruthy();
        expect(getByTestId("viewer-filmstrip-p120")).toBeTruthy(); // window edge
        expect(getByTestId("viewer-filmstrip-p080")).toBeTruthy();
        // …and not the rest of the library.
        expect(queryByTestId("viewer-filmstrip-p199")).toBeNull();
        expect(queryByTestId("viewer-filmstrip-p000")).toBeNull();
      } finally {
        many.close();
      }
    });
  });

  /**
   * A single tap is the platform gesture for "get the furniture out of my way",
   * not for "show me metadata". The info surface has its own button.
   */
  it("toggles chrome on tap and opens the sheet from the info button", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());

    expect(getByTestId("viewer-top-bar")).toBeTruthy();
    expect(queryByTestId("viewer-detail-scroll")).toBeNull();

    fireEvent.press(getByTestId("viewer-image-hashA"));

    await settleDb();
    expect(queryByTestId("viewer-top-bar")).toBeNull();
    fireEvent.press(getByTestId("viewer-image-hashA"));
    await settleDb();

    await openSheet({ getByTestId });
    await waitFor(() => expect(getByTestId("viewer-detail-scroll")).toBeTruthy());
  });

  describe("the info sheet", () => {
    it("renders EXIF, camera, people, location and similar photos from the detail payload", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      await openSheet(utils);

      await waitFor(() => expect(utils.getByTestId("viewer-camera-name")).toBeTruthy());
      expect(utils.getByText("Pixel 8")).toBeTruthy();
      expect(utils.getByText("ƒ / 1.8 · 1/250 · 24 mm · ISO400")).toBeTruthy();
      expect(utils.getByText("IMG_0001.JPG")).toBeTruthy();
      expect(utils.getByText("4032 × 3024 · 12.2 MP")).toBeTruthy();
      expect(utils.getByText("2.4 MB")).toBeTruthy();
      expect(utils.getByTestId("viewer-person-7")).toBeTruthy();
      expect(utils.getByTestId("viewer-similar-hashB")).toBeTruthy();
      // Scene labels come from the same payload and route into search.
      expect(utils.getByTestId("viewer-attribute-sunny")).toBeTruthy();
      expect(utils.getByTestId("viewer-category-beach")).toBeTruthy();
    });

    it("draws the map preview from the mirror's own coordinates", async () => {
      await t.db.run(sql`UPDATE remote_photo SET latitude = 52.52, longitude = 13.405 WHERE id = ${PHOTO_ID}`);
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-map")).toBeTruthy());
      expect(utils.getByTestId("viewer-coordinates")).toBeTruthy();
    });

    /**
     * Album membership is mirrored, so this section is offline-capable even for
     * a photo whose detail payload has never been fetched — better than the web,
     * which spends a request on it (doc 07, capability #52).
     */
    it("lists albums from the mirror with no network at all", async () => {
      await t.db.run(
        sql`INSERT INTO user_album (id, title, owner_id, shared, favorited, photo_count) VALUES (3, 'Holiday', 1, 0, 0, 1)`
      );
      await t.db.run(sql`INSERT INTO user_album_photo (album_id, photo_id, ordering) VALUES (3, ${PHOTO_ID}, 0)`);
      globalThis.__mockNetworkConnected = false;
      useAuthStore.setState({ userId: 1 });

      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      await openSheet(utils);
      await waitFor(() => expect(utils.getByText("Holiday")).toBeTruthy());
      expect(utils.getByTestId("viewer-album-remove-3")).toBeTruthy();
    });

    /**
     * The honest offline state: a photo whose detail payload was never cached
     * must SAY the details are not here, never render a screen of empty rows
     * that reads as "this photo has no camera" (doc 07 §1.3).
     */
    it("explains, rather than blanks, when the detail payload was never cached", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-camera-unsynced")).toBeTruthy());
      expect(utils.getByTestId("viewer-file-unsynced")).toBeTruthy();
      expect(utils.getByTestId("viewer-people-unsynced")).toBeTruthy();
      expect(utils.getByTestId("viewer-similar-unsynced")).toBeTruthy();
      // The mirror's own facts are still there.
      expect(utils.getByTestId("viewer-header-place")).toBeTruthy();
    });

    it("renders the cached payload offline and says it is cached", async () => {
      await putPhotoDetail(t.db, PHOTO_ID, JSON.stringify(PHOTO_DETAIL), Date.now());
      globalThis.__mockNetworkConnected = false;

      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-from-cache")).toBeTruthy());
      expect(utils.getByText("Pixel 8")).toBeTruthy();
    });

    it("loads the details again when a caption was sent while they were on their way", async () => {
      const kept = (place: string, caption: string) => ({
        ...PHOTO_DETAIL,
        search_location: place,
        captions_json: { user_caption: caption },
      });
      await putPhotoDetail(t.db, PHOTO_ID, JSON.stringify(kept("Hamburg", "Old")), 1);
      let asked = 0;
      const client = makeMockClient(async (url) => {
        if (!url.includes("/photos/hashA/")) return jsonResponse({}, 404);
        asked += 1;
        if (asked > 1) return jsonResponse(kept("Potsdam", "New"));
        const sentAt = Date.now() + 1;
        const { outboxId } = await captionPhoto(t.db, { imageHash: "hashA", caption: "New" }, sentAt);
        await deleteOutboxRow(t.db, outboxId, sentAt);
        while (Date.now() <= sentAt) await new Promise((resolve) => setTimeout(resolve, 1));
        return jsonResponse(kept("Berlin", "Old"));
      });

      await renderWithDb(<PhotoViewerScreen />, t.db, client);

      const cached = async (): Promise<unknown> => JSON.parse((await getPhotoDetail(t.db, PHOTO_ID))?.payload ?? "null");
      await waitFor(async () => expect(await cached()).toMatchObject(kept("Potsdam", "New")));
    });

    it("highlights a face on the photo when its person chip is tapped", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-person-7")).toBeTruthy());
      expect(utils.queryByTestId("viewer-face-overlay")).toBeNull();
      fireEvent.press(utils.getByTestId("viewer-person-7"));
      await settleDb();
      await waitFor(() => expect(utils.getByTestId("viewer-face-overlay")).toBeTruthy());
    });

    function faceClient(sent: { url: string; body: unknown }[], detailLoads: { count: number }) {
      return makeMockClient(async (url, init) => {
        if (init?.method === "POST") sent.push({ url: url.replace("https://test.local/api", ""), body: JSON.parse(String(init.body)) });
        if (url.endsWith("/labelfaces")) return jsonResponse({ status: true, results: [], updated: [], not_updated: [] });
        if (url.endsWith("/deletefaces")) return jsonResponse({ status: true, deleted_ids: [7], results: [], deleted: [], not_deleted: [] });
        if (url.includes("/photos/hashA/")) {
          detailLoads.count += 1;
          return jsonResponse(PHOTO_DETAIL);
        }
        return jsonResponse({}, 404);
      });
    }

    it("gives a face to another person and reloads the photo's people", async () => {
      const sent: { url: string; body: unknown }[] = [];
      const detailLoads = { count: 0 };
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, faceClient(sent, detailLoads));
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-person-reassign-7")).toBeTruthy());
      const loadsBefore = detailLoads.count;

      fireEvent.press(utils.getByTestId("viewer-person-reassign-7"));
      await settleDb();
      fireEvent.changeText(utils.getByTestId("assign-name-input"), "Grace");
      await settleDb();
      fireEvent.press(utils.getByTestId("assign-name-create"));
      await settleDb();

      await waitFor(() => expect(sent).toEqual([{ url: "/labelfaces", body: { face_ids: [7], person_name: "Grace" } }]));
      await waitFor(() => expect(detailLoads.count).toBeGreaterThan(loadsBefore));
    });

    it("removes a face from the photo after confirming", async () => {
      const sent: { url: string; body: unknown }[] = [];
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, faceClient(sent, { count: 0 }));
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-person-remove-7")).toBeTruthy());

      fireEvent.press(utils.getByTestId("viewer-person-remove-7"));
      await settleDb();
      expect(alert.mock.lastCall?.[0]).toBe("Remove the face of Ada?");
      expect(sent).toEqual([]);
      pressAlertButton(alert, "Remove face");
      await settleDb();

      await waitFor(() => expect(sent).toEqual([{ url: "/deletefaces", body: { face_ids: [7] } }]));
      alert.mockRestore();
    });

    it("keeps changing and removing faces off while offline", async () => {
      globalThis.__mockNetworkConnected = false;
      await putPhotoDetail(t.db, PHOTO_ID, JSON.stringify(PHOTO_DETAIL), Date.now());
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, faceClient([], { count: 0 }));
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-person-remove-7")).toBeTruthy());
      expect(utils.getByTestId("viewer-person-remove-7").props.accessibilityState).toHaveProperty("disabled", true);
      expect(utils.getByTestId("viewer-person-reassign-7").props.accessibilityState).toHaveProperty("disabled", true);
    });
  });

  /**
   * #2577: face boxes come in pixels of the big thumbnail (1440x1080 for a
   * 4032x3024 photo at the default BIG_THUMBNAIL_HEIGHT), not of the original.
   * Divided by the original's size, a face in the middle was drawn near the
   * top-left corner.
   */
  it("places a face box by the big thumbnail it was found on", async () => {
    const middleFace = { top: 405, bottom: 675, left: 540, right: 900 };
    const client = makeMockClient(async (url) => {
      if (url.includes("/photos/hashA/")) {
        return jsonResponse({
          ...PHOTO_DETAIL,
          people: [{ ...PHOTO_DETAIL.people[0], location: middleFace }],
        });
      }
      return jsonResponse({}, 404);
    });
    const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
    await openSheet(utils);
    await waitFor(() => expect(utils.getByTestId("viewer-person-7")).toBeTruthy());
    fireEvent.press(utils.getByTestId("viewer-person-7"));
    await settleDb();
    await waitFor(() => expect(utils.getByTestId("viewer-face-overlay")).toBeTruthy());

    const window = Dimensions.get("window");
    const image = containedRect(1440, 1080, window.width, window.height);
    const overlay = utils.getByTestId("viewer-face-overlay");
    expect(image).not.toBeNull();
    if (!image) return;
    // Measured on the big thumbnail, not on the original.
    const faceSpace = jest.mocked(useImagePixelSize).mock.lastCall?.[0];
    expect(faceSpace?.uri).toContain("/media/thumbnails_big/hashA");
    // The middle quarter of the picture, wherever the slide letterboxes it.
    expect(overlay.props.style).toHaveProperty("left", image.left + image.width * 0.375);
    expect(overlay.props.style).toHaveProperty("top", image.top + image.height * 0.375);
    expect(overlay.props.style).toHaveProperty("width", image.width * 0.25);
    expect(overlay.props.style).toHaveProperty("height", image.height * 0.25);
  });

  describe("editing", () => {
    /** The caption is offline-capable, so it must land in the outbox. */
    it("writes a caption edit to the mirror and the outbox", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-caption-text")).toBeTruthy());

      fireEvent.press(utils.getByTestId("viewer-caption-edit"));

      await settleDb();
      fireEvent.changeText(utils.getByTestId("viewer-caption-input"), "Sunset in Berlin");
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-caption-save"));
      await settleDb();

      await waitFor(async () => {
        const row = await t.db.get<{ kind: string; payload: string } | undefined>(sql`SELECT kind, payload FROM outbox ORDER BY id DESC LIMIT 1`);
        expect(row?.kind).toBe("caption");
        expect(JSON.parse(row?.payload ?? "{}")).toMatchObject({
          imageHash: "hashA",
          caption: "Sunset in Berlin",
        });
      });
      expect(notifyOutboxWrite).toHaveBeenCalled();
    });

    it("shows the caption that was just saved, not the one the server sent before", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-caption-text")).toBeTruthy());

      fireEvent.press(utils.getByTestId("viewer-caption-edit"));
      await settleDb();
      fireEvent.changeText(utils.getByTestId("viewer-caption-input"), "Sunset in Berlin");
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-caption-save"));
      await settleDb();
      utils.unmount();

      const again = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      await openSheet(again);
      await settleDb();
      expect(again.getByTestId("viewer-caption-text")).toHaveTextContent("Sunset in Berlin");
    });

    it("reads a photo again after making it public, so the menu offers to make it private", async () => {
      useAuthStore.setState({ userId: 1 });
      jest.mocked(runSync).mockClear();
      const client = makeMockClient(async (url) => {
        if (url.includes("/photosedit/makepublic/")) return jsonResponse({ status: true });
        if (url.includes("/photos/hashA/")) return jsonResponse(PHOTO_DETAIL);
        return jsonResponse({}, 404);
      });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      fireEvent.press(utils.getByTestId("viewer-more"));
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-menu-public"));

      await waitFor(() => expect(jest.mocked(runSync).mock.lastCall?.[1]).toEqual({ userId: 1, reason: "manual" }));
    });

    it("offers the model's caption suggestion from the cached payload", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      await openSheet(utils);
      // Wait for the payload itself, not just for the (always-present) button:
      // the suggestion lives in `captions_json`.
      await waitFor(() => expect(utils.getByTestId("viewer-caption-text")).toBeTruthy());
      fireEvent.press(utils.getByTestId("viewer-caption-edit"));
      await settleDb();
      expect(utils.getByTestId("viewer-caption-suggestion")).toBeTruthy();
    });

    /**
     * Timestamp edit reorders the timeline, so it is an online-only direct call
     * (doc 07 §4) — and it must say so instead of failing silently.
     */
    it("disables the timestamp edit while offline", async () => {
      globalThis.__mockNetworkConnected = false;
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-timestamp-edit")).toBeTruthy());
      expect(utils.getByTestId("viewer-timestamp-edit").props.accessibilityState).toHaveProperty("disabled", true);
    });

    /** The free-text prompt is gone: the date and time come from the platform picker. */
    it("patches the timestamp picked in the date-and-time picker", async () => {
      const seen: string[] = [];
      const client = makeMockClient(async (url, init) => {
        if (url.includes("/photos/edit/hashA/")) {
          seen.push(String(init?.body));
          return jsonResponse({ image_hash: "hashA" });
        }
        if (url.includes("/photos/hashA/")) return jsonResponse(PHOTO_DETAIL);
        return jsonResponse({}, 404);
      });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-timestamp-edit")).toBeTruthy());

      fireEvent.press(utils.getByTestId("viewer-timestamp-edit"));

      await settleDb();
      fireEvent(
        utils.getByTestId("viewer-timestamp-picker-wheel"),
        "onValueChange",
        { type: "set", nativeEvent: { timestamp: 0, utcOffset: 0 } },
        new Date(2020, 4, 6, 7, 8, 9)
      );
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-timestamp-picker-save"));
      await settleDb();

      await waitFor(() => expect(seen).toHaveLength(1));
      expect(JSON.parse(seen[0])).toEqual({ exif_timestamp: "2020-05-06T07:08:09" });
    });
  });

  describe("the action bar and its sheets", () => {
    beforeEach(async () => {
      mockDownloadAsync.mockClear();
      jest.mocked(Sharing.shareAsync).mockClear();
    });

    it("shares a server original through the system share sheet", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      fireEvent.press(utils.getByTestId("viewer-share"));
      await settleDb();
      await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
      expect(mockDownloadAsync.mock.lastCall?.[0]).toContain("/media/photos/hashA");
      const [uri, options] = jest.mocked(Sharing.shareAsync).mock.lastCall ?? [];
      expect(uri).toMatch(/^file:\/\/\/cache\/share\/.+\.jpg$/);
      expect(options).toMatchObject({ mimeType: "image/jpeg" });
    });

    /** The phone already has the file: nothing to download, and it works offline. */
    it("shares the phone's own copy without the server", async () => {
      await insertLocalAsset(t.db, { id: "L7", hash: "hashA", uri: "file:///dcim/IMG_0001.jpg" });
      await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["L7"] });
      globalThis.__mockNetworkConnected = false;
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      fireEvent.press(utils.getByTestId("viewer-share"));
      await settleDb();
      await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
      expect(jest.mocked(Sharing.shareAsync).mock.lastCall?.[0]).toBe("file:///dcim/IMG_0001.jpg");
      expect(mockDownloadAsync).not.toHaveBeenCalled();
    });

    /** Archive has a mirror column and a bulk endpoint, so it rides the outbox like hide. */
    it("archives through the outbox from the more sheet, offline too", async () => {
      globalThis.__mockNetworkConnected = false;
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      fireEvent.press(utils.getByTestId("viewer-more"));
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-menu-archive"));
      await settleDb();

      expect(await lastOutbox(t)).toEqual({ kind: "archive", payload: { imageHashes: ["hashA"], archived: true } });
      expect(await t.db.get(sql`SELECT archived FROM remote_photo WHERE id = ${PHOTO_ID}`)).toEqual({ archived: 1 });
      expect(notifyOutboxWrite).toHaveBeenCalled();
      // The sheet closed itself.
      expect(utils.queryByTestId("viewer-more-sheet")).toBeNull();
    });

    it("opens a search for similar photos from the more sheet", async () => {
      const router = mockRouter();
      router.push.mockClear();
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      fireEvent.press(utils.getByTestId("viewer-more"));
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-menu-find-similar"));
      await settleDb();
      expect(router.push).toHaveBeenCalledWith(`/(tabs)/search?similar_to=${PHOTO_ID}`);
    });

    it("offers a photo link only for the user's own photo", async () => {
      useAuthStore.setState({ userId: 1 });
      const own = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      fireEvent.press(own.getByTestId("viewer-more"));
      await settleDb();
      expect(own.getByTestId("viewer-menu-photo-link")).toBeTruthy();
      own.unmount();

      useAuthStore.setState({ userId: 2 });
      const theirs = await renderWithDb(<PhotoViewerScreen />, t.db, onlineClient());
      fireEvent.press(theirs.getByTestId("viewer-more"));
      await settleDb();
      expect(theirs.getByTestId("viewer-more-sheet")).toBeTruthy();
      expect(theirs.queryByTestId("viewer-menu-photo-link")).toBeNull();
      useAuthStore.setState({ userId: null });
    });

    it("rates from the more sheet", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      fireEvent.press(utils.getByTestId("viewer-more"));
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-star-3"));
      await settleDb();
      expect(await lastOutbox(t)).toEqual({ kind: "rating", payload: { imageHash: "hashA", rating: 3 } });
    });

    /** The server turns the photo; the viewer asks for its thumbnail anew instead of the cached one. */
    it("rotates on the server and re-fetches the image", async () => {
      const bodies: string[] = [];
      const client = makeMockClient(async (url, init) => {
        if (url.includes("/photosedit/rotate/")) {
          bodies.push(String(init?.body));
          return jsonResponse({ status: true, image_hash: "hashA", local_orientation: 8, last_modified: "2024-01-03T10:00:00Z" });
        }
        if (url.includes("/photos/hashA/")) return jsonResponse(PHOTO_DETAIL);
        return jsonResponse({}, 404);
      });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      expect(imageUri(utils, "viewer-image-hashA")).not.toContain("v=");

      fireEvent.press(utils.getByTestId("viewer-edit"));

      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-menu-rotate-right"));
      await settleDb();

      await waitFor(() => expect(bodies).toHaveLength(1));
      // Clockwise is a negative angle for the server (#2595).
      expect(JSON.parse(bodies[0])).toEqual({ image_hash: "hashA", angle: -90 });
      await waitFor(() => expect(imageUri(utils, "viewer-image-hashA")).toMatch(/\?v=\d+$/));
    });

    it("does not turn a photo twice when it is turned again after a lost answer (#3267)", async () => {
      const bodies: string[] = [];
      let answers = 0;
      const client = makeMockClient(async (url, init) => {
        if (url.includes("/photosedit/rotate/")) {
          bodies.push(String(init?.body));
          answers += 1;
          if (answers === 1) throw new TypeError("Network request failed");
          return jsonResponse(
            {
              errors: [
                {
                  field: "detail",
                  message: "turned elsewhere",
                  code: "turn_moved_on",
                  turn_state: "render-4",
                  local_orientation: "8",
                },
              ],
            },
            409
          );
        }
        if (url.includes("/photos/hashA/")) return jsonResponse({ ...PHOTO_DETAIL, turn_state: "render-3" });
        return jsonResponse({}, 404);
      });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      const turnRight = async () => {
        fireEvent.press(utils.getByTestId("viewer-edit"));
        await settleDb();
        fireEvent.press(utils.getByTestId("viewer-menu-rotate-right"));
        await settleDb();
      };

      await turnRight();
      await waitFor(() => expect(useToastStore.getState().toasts.at(-1)?.message).toBe("Could not rotate the photo"));
      await turnRight();

      await waitFor(() =>
        expect(useToastStore.getState().toasts.at(-1)?.message).toBe(
          "This photo was already turned or changed. It now shows how it is on the server."
        )
      );
      expect(bodies.map((body): unknown => JSON.parse(body))).toEqual([
        { image_hash: "hashA", angle: -90, from_turn_state: "render-3" },
        { image_hash: "hashA", angle: -90, from_turn_state: "render-3" },
      ]);
      await waitFor(() => expect(imageUri(utils, "viewer-image-hashA")).toMatch(/\?v=\d+$/));
    });

    it("sets the location to a place found by name", async () => {
      const patches: string[] = [];
      const client = makeMockClient(async (url, init) => {
        if (url.includes("/geocode/search")) {
          return jsonResponse([{ display_name: "Lisbon, Portugal", lat: 38.72, lon: -9.14 }]);
        }
        if (url.includes("/photos/edit/hashA/")) {
          patches.push(String(init?.body));
          return jsonResponse({ image_hash: "hashA", geocoded: true });
        }
        if (url.includes("/photos/hashA/")) return jsonResponse(PHOTO_DETAIL);
        return jsonResponse({}, 404);
      });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-location-edit")).toBeTruthy());
      fireEvent.press(utils.getByTestId("viewer-location-edit"));
      await settleDb();
      fireEvent.changeText(utils.getByTestId("viewer-location-search"), "Lisbon");
      await settleDb();

      await waitFor(() => expect(utils.getByTestId("viewer-location-result-0")).toBeTruthy());
      fireEvent.press(utils.getByTestId("viewer-location-result-0"));
      await settleDb();

      await waitFor(() => expect(patches).toHaveLength(1));
      expect(JSON.parse(patches[0])).toEqual({ exif_gps_lat: 38.72, exif_gps_lon: -9.14 });
    });

    it("removes the location after asking", async () => {
      await t.db.run(sql`UPDATE remote_photo SET latitude = 52.52, longitude = 13.405 WHERE id = ${PHOTO_ID}`);
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      const patches: string[] = [];
      const client = makeMockClient(async (url, init) => {
        if (url.includes("/photos/edit/hashA/")) {
          patches.push(String(init?.body));
          return jsonResponse({ image_hash: "hashA" });
        }
        if (url.includes("/photos/hashA/")) return jsonResponse(PHOTO_DETAIL);
        return jsonResponse({}, 404);
      });
      try {
        const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
        await openSheet(utils);
        await waitFor(() => expect(utils.getByTestId("viewer-location-edit")).toBeTruthy());
        fireEvent.press(utils.getByTestId("viewer-location-edit"));
        await settleDb();
        fireEvent.press(utils.getByTestId("viewer-location-remove"));
        await settleDb();
        expect(patches).toHaveLength(0);
        pressAlertButton(alert, "Remove location");

        await waitFor(() => expect(patches).toHaveLength(1));
        expect(JSON.parse(patches[0])).toEqual({ exif_gps_lat: null, exif_gps_lon: null });
      } finally {
        alert.mockRestore();
      }
    });

    it("shows the photo's tags and adds one", async () => {
      const posts: { url: string; body: string }[] = [];
      const client = makeMockClient(async (url, init) => {
        if (init?.method === "POST" && url.includes("/tags/")) {
          posts.push({ url, body: String(init.body) });
          if (url.endsWith("/tags/")) return jsonResponse({ id: 5, name: "sunset", photo_count: 0 });
          return jsonResponse({ id: 5, name: "sunset", photo_count: 1 });
        }
        if (url.includes("/tags/?photo=")) {
          return jsonResponse({ results: [{ id: 1, name: "beach", photo_count: 3, cover_photos: [] }], next: null });
        }
        if (url.includes("/tags/")) return jsonResponse({ results: [], next: null });
        if (url.includes("/photos/hashA/")) return jsonResponse(PHOTO_DETAIL);
        return jsonResponse({}, 404);
      });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-tag-1")).toBeTruthy());

      fireEvent.press(utils.getByTestId("viewer-tags-edit"));

      await settleDb();
      fireEvent.changeText(utils.getByTestId("viewer-tag-input"), "sunset");
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-tag-add"));
      await settleDb();

      await waitFor(() => expect(posts).toHaveLength(2));
      expect(JSON.parse(posts[0].body)).toEqual({ name: "sunset" });
      expect(posts[1].url).toContain("/tags/5/add/");
      expect(JSON.parse(posts[1].body)).toEqual({ photos: [PHOTO_ID] });
    });

    /** Tags are not mirrored: offline the section says so instead of showing none. */
    it("says tags need a connection while offline", async () => {
      globalThis.__mockNetworkConnected = false;
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-tags-offline")).toBeTruthy());
      expect(utils.getByTestId("viewer-tags-edit").props.accessibilityState).toHaveProperty("disabled", true);
      expect(utils.getByTestId("viewer-location-edit").props.accessibilityState).toHaveProperty("disabled", true);
    });

    it("deletes a trashed photo for good after asking", async () => {
      await t.db.run(sql`UPDATE remote_photo SET in_trashcan = 1 WHERE id = ${PHOTO_ID}`);
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      const deletes: string[] = [];
      const client = makeMockClient(async (url, init) => {
        if (init?.method === "DELETE" && url.includes("/photosedit/delete/")) {
          deletes.push(String(init.body));
          return jsonResponse({ status: true, deleted: ["hashA"], not_deleted: [] });
        }
        if (url.includes("/photos/hashA/")) return jsonResponse(PHOTO_DETAIL);
        return jsonResponse({}, 404);
      });
      try {
        const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
        fireEvent.press(utils.getByTestId("viewer-more"));
        await settleDb();
        fireEvent.press(utils.getByTestId("viewer-menu-delete-permanent"));
        await settleDb();
        expect(deletes).toHaveLength(0);
        pressAlertButton(alert, "Delete permanently");

        await waitFor(() => expect(deletes).toHaveLength(1));
        expect(JSON.parse(deletes[0])).toEqual({ image_hashes: ["hashA"] });
      } finally {
        alert.mockRestore();
      }
    });
  });

  describe("media types", () => {
    it("plays the active slide as video and leaves the rest as posters", async () => {
      await seedRemotePhotos(t.db, [
        remotePhoto({
          id: "22222222-2222-4222-8222-222222222222",
          imageHash: "hashV",
          type: "video",
          timestamp: Date.UTC(2024, 0, 2),
        }),
      ]);
      globalThis.__mockSearchParams = { id: "hashV" };

      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      const view = utils.getByTestId("viewer-video-hashV");
      expect(view).toBeTruthy();
      // Both slides exist, but only one player is ever mounted.
      expect(utils.getByTestId("viewer-image-hashA")).toBeTruthy();
    });

    /**
     * The big thumbnail of a GIF is one frame. Animating it means the originals
     * endpoint — but only for the slide being looked at, since originals are
     * full-size files and the pager window holds hundreds.
     */
    it("loads an animated GIF from the originals endpoint", async () => {
      const client = makeMockClient(async (url) => {
        if (url.includes("/photos/hashA/"))
          return jsonResponse({ ...PHOTO_DETAIL, image_path: ["/data/photos/anim.gif"] });
        return jsonResponse({}, 404);
      });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await waitFor(() =>
        expect(utils.getByTestId("viewer-image-hashA").props.source).toHaveProperty(
          "uri",
          expect.stringContaining("/media/photos/hashA")
        )
      );
    });
  });

  it("offers a filmstrip over the pager window", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "33333333-3333-4333-8333-333333333333", imageHash: "hashC", timestamp: Date.UTC(2024, 0, 2) }),
    ]);
    const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
    expect(utils.getByTestId("viewer-filmstrip")).toBeTruthy();
    expect(utils.getByTestId("viewer-filmstrip-33333333-3333-4333-8333-333333333333")).toBeTruthy();
  });

  /**
   * Device-run report: "Lightbox does not seem to be implemented". It was — but
   * every caller guarded with `if (item.imageHash)`, and a camera-roll asset
   * has no image hash until it is hashed, so tapping one did nothing at all.
   */
  describe("local-only camera-roll assets", () => {
    beforeEach(async () => {
      await insertLocalAsset(t.db, { id: "L1", hash: null, uri: "ph://L1" });
      await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["L1"] });
      globalThis.__mockSearchParams = { id: "L1" };
    });

    it("opens by local asset id and renders from the camera-roll uri", async () => {
      const { getByTestId } = await renderWithDb(<PhotoViewerScreen />, t.db);
      const image = getByTestId("viewer-image-L1");
      expect(image).toBeTruthy();
      expect(image.props.source).toEqual({ uri: "ph://L1" });
    });

    it("hides server-only affordances and says why", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      // No server row → no action bar full of no-ops: Share alone.
      expect(utils.queryByTestId("viewer-action-bar")).toBeNull();
      expect(utils.getByTestId("viewer-local-action-bar")).toBeTruthy();
      expect(utils.getByTestId("viewer-share")).toBeTruthy();
      expect(utils.queryByTestId("viewer-favorite")).toBeNull();
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-local-only")).toBeTruthy());
      // Server-backed sections are replaced by one explanation, not by blanks.
      expect(utils.queryByTestId("viewer-camera-section")).toBeNull();
      expect(utils.queryByTestId("viewer-albums-section")).toBeNull();
    });

    it("still shows the photo's own date from the camera roll", async () => {
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      await openSheet(utils);
      await waitFor(() => expect(utils.getByTestId("viewer-local-created")).toBeTruthy());
    });
  });
});
