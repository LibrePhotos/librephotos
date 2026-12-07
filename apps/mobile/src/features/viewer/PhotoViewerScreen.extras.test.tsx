import { act, fireEvent, waitFor } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { useVideoPlayer } from "expo-video";
import { PhotoViewerScreen } from "./PhotoViewerScreen";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb, settleDb } from "@/test/test-utils";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";

jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: jest.fn<void, unknown[]>() }));
jest.mock("@/sync/run", () => ({ runSync: jest.fn(async () => null) }));

type DownloadResult = { uri: string; status: number; headers: Record<string, string>; mimeType: string | null };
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
const mockSaveToLibraryAsync = jest.fn<Promise<void>, [uri: string]>(async () => {});
jest.mock("expo-media-library/legacy", () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  saveToLibraryAsync: (uri: string) => mockSaveToLibraryAsync(uri),
}));
jest.mock("./useImagePixelSize", () => ({
  useImagePixelSize: jest.fn(() => ({ width: 1440, height: 1080 })),
}));

const PHOTO_ID = "11111111-1111-4111-8111-111111111111";

const DETAIL = {
  id: PHOTO_ID,
  camera: null,
  exif_gps_lat: null,
  exif_gps_lon: null,
  exif_timestamp: "2024-01-03T10:00:00",
  search_captions: null,
  search_location: null,
  captions_json: { user_caption: "", im2txt: "" },
  big_thumbnail_url: "",
  small_square_thumbnail_url: "",
  geolocation_json: null,
  people: [],
  image_hash: "hashA",
  image_path: ["/data/photos/2024/IMG_0001.JPG"],
  rating: 0,
  hidden: false,
  public: false,
  in_trashcan: false,
  removed: false,
  size: 1000,
  shared_to: [],
  similar_photos: [],
  video: false,
  owner: { id: 1, username: "u", first_name: "", last_name: "" },
  shutter_speed: null,
  height: 3024,
  width: 4032,
  fstop: null,
  iso: null,
  focal_length: null,
  focalLength35Equivalent: null,
  subjectDistance: null,
  digitalZoomRatio: null,
  lens: null,
  embedded_media: [],
};

const OCR = {
  text: "OPEN 9-5\nCafe",
  blocks: [
    {
      text: "OPEN 9-5",
      box: [
        [0.1, 0.1],
        [0.5, 0.1],
        [0.5, 0.2],
        [0.1, 0.2],
      ],
    },
    {
      text: "Cafe",
      box: [
        [0.2, 0.5],
        [0.4, 0.5],
        [0.4, 0.6],
        [0.2, 0.6],
      ],
    },
  ],
};

const SITE_SETTINGS = {
  allow_registration: false,
  allow_upload: true,
  skip_patterns: "",
  map_api_key: "",
  map_api_provider: "photon",
  map_tile_provider: "osm",
  captioning_model: "none",
  tagging_model: "openclip_vitb32",
  face_recognition_model: "HOG",
};

type MockPlayer = { addListener: jest.Mock<{ remove: () => void }, [event: string, listener: () => void]> };

function isMockPlayer(value: unknown): value is MockPlayer {
  return typeof value === "object" && value !== null && "addListener" in value && jest.isMockFunction(value.addListener);
}

function listenerOf(event: string): () => void {
  const player: unknown = jest.mocked(useVideoPlayer).mock.results.at(-1)?.value;
  const listener = isMockPlayer(player) ? player.addListener.mock.calls.find(([name]) => name === event)?.[1] : undefined;
  return () => listener?.();
}

type Request = { url: string; body: unknown };

function messages(): string[] {
  return useToastStore.getState().toasts.map((toast) => toast.message);
}

function serverWith(detail: object, settings: object = {}) {
  const requests: Request[] = [];
  const client = makeMockClient(async (url, init) => {
    requests.push({ url, body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null });
    if (url.includes("/photosedit/generateim2txt/")) return jsonResponse({ status: true });
    if (url.includes("/photos/hashA/")) return jsonResponse(detail);
    if (url.includes("/sitesettings")) return jsonResponse(settings);
    return jsonResponse({}, 404);
  });
  return { client, requests };
}

describe("PhotoViewerScreen extras", () => {
  let t: TestDb;
  beforeEach(async () => {
    useSettingsStore.setState({ serverUrl: "https://test.local" });
    useToastStore.setState({ toasts: [] });
    useAuthStore.setState({ userId: 1 });
    globalThis.__mockSearchParams = { id: "hashA" };
    jest.mocked(Clipboard.setStringAsync).mockClear();
    mockDownloadAsync.mockClear();
    mockSaveToLibraryAsync.mockClear();
    t = createTestDb();
    await seedRemotePhotos(t.db, [remotePhoto({ id: PHOTO_ID, imageHash: "hashA", timestamp: Date.UTC(2024, 0, 3) })]);
  });
  afterEach(() => {
    t.close();
    globalThis.__mockSearchParams = undefined;
    globalThis.__mockNetworkConnected = undefined;
  });

  describe("caption suggestion", () => {
    it("asks the server for a caption and reads the photo again", async () => {
      const { client, requests } = serverWith(DETAIL, { ...SITE_SETTINGS, captioning_available: true });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      fireEvent.press(utils.getByTestId("viewer-info"));
      await waitFor(() => expect(utils.getByTestId("viewer-caption-empty")).toBeTruthy());
      fireEvent.press(utils.getByTestId("viewer-caption-edit"));
      await settleDb();
      const before = requests.filter((r) => r.url.includes("/photos/hashA/")).length;

      fireEvent.press(utils.getByTestId("viewer-caption-generate"));

      await waitFor(() =>
        expect(requests.find((r) => r.url.includes("/photosedit/generateim2txt/"))?.body).toEqual({
          image_hash: "hashA",
        })
      );
      await waitFor(() =>
        expect(requests.filter((r) => r.url.includes("/photos/hashA/")).length).toBeGreaterThan(before)
      );
    });

    it("is not offered when the server cannot write captions", async () => {
      const { client } = serverWith(DETAIL, { ...SITE_SETTINGS, captioning_available: false });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      fireEvent.press(utils.getByTestId("viewer-info"));
      await waitFor(() => expect(utils.getByTestId("viewer-caption-empty")).toBeTruthy());
      fireEvent.press(utils.getByTestId("viewer-caption-edit"));
      await waitFor(() => expect(utils.getByTestId("viewer-caption-input")).toBeTruthy());
      await settleDb();
      expect(utils.queryByTestId("viewer-caption-generate")).toBeNull();
    });

    it("is not offered by a server that does not say it can write captions", async () => {
      const { client } = serverWith(DETAIL, SITE_SETTINGS);
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      fireEvent.press(utils.getByTestId("viewer-info"));
      await waitFor(() => expect(utils.getByTestId("viewer-caption-empty")).toBeTruthy());
      fireEvent.press(utils.getByTestId("viewer-caption-edit"));
      await waitFor(() => expect(utils.getByTestId("viewer-caption-input")).toBeTruthy());
      await settleDb();
      expect(utils.queryByTestId("viewer-caption-generate")).toBeNull();
    });

    it("leaves the caption of someone else's photo alone", async () => {
      useAuthStore.setState({ userId: 2 });
      const { client } = serverWith(DETAIL, { ...SITE_SETTINGS, captioning_available: true });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      fireEvent.press(utils.getByTestId("viewer-info"));
      await waitFor(() => expect(utils.getByTestId("viewer-caption-empty")).toBeTruthy());
      expect(utils.queryByTestId("viewer-caption-edit")).toBeNull();
    });
  });

  describe("live text", () => {
    it("draws the text boxes and copies the tapped one", async () => {
      const { client } = serverWith({ ...DETAIL, ocr: OCR });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await waitFor(() => expect(utils.getByTestId("viewer-live-text")).toBeTruthy());
      expect(utils.queryByTestId("viewer-ocr-block-0")).toBeNull();

      fireEvent.press(utils.getByTestId("viewer-live-text"));
      await settleDb();
      expect(utils.getByTestId("viewer-ocr-block-1")).toBeTruthy();

      fireEvent.press(utils.getByTestId("viewer-ocr-block-0"));
      fireEvent.press(utils.getByTestId("viewer-ocr-block-0"));
      await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith("OPEN 9-5"));
      expect(Clipboard.setStringAsync).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(messages()).toContain("Text copied"));
    });

    it("says so when the text could not be copied", async () => {
      jest.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error("denied"));
      const { client } = serverWith({ ...DETAIL, ocr: OCR });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await waitFor(() => expect(utils.getByTestId("viewer-live-text")).toBeTruthy());
      fireEvent.press(utils.getByTestId("viewer-live-text"));
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-ocr-block-1"));
      await waitFor(() => expect(messages()).toContain("Could not copy the text"));
    });

    it("shows all the text to select and copies it", async () => {
      const { client } = serverWith({ ...DETAIL, ocr: OCR });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await waitFor(() => expect(utils.getByTestId("viewer-live-text")).toBeTruthy());
      fireEvent.press(utils.getByTestId("viewer-live-text"));
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-ocr-show-all"));
      await settleDb();

      expect(utils.getByTestId("viewer-ocr-text")).toHaveTextContent("OPEN 9-5 Cafe");
      fireEvent.press(utils.getByTestId("viewer-ocr-copy-all"));
      await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith(OCR.text));
    });

    it("offers no live text for a photo without any", async () => {
      const { client } = serverWith(DETAIL);
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await settleDb();
      expect(utils.queryByTestId("viewer-live-text")).toBeNull();
    });
  });

  describe("motion photos", () => {
    beforeEach(async () => {
      await t.db.run(`UPDATE remote_photo SET type = 'motion' WHERE id = '${PHOTO_ID}'`);
    });

    it("plays the embedded clip from the Live button until it ends", async () => {
      const { client } = serverWith(DETAIL);
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await waitFor(() => expect(utils.getByTestId("viewer-motion")).toBeTruthy());

      fireEvent.press(utils.getByTestId("viewer-motion"));
      await settleDb();

      expect(utils.getByTestId("viewer-motion-clip")).toBeTruthy();
      const source: unknown = jest.mocked(useVideoPlayer).mock.lastCall?.[0];
      expect(source).toMatchObject({ uri: "https://test.local/media/embedded_media/hashA" });

      const ended = listenerOf("playToEnd");
      act(() => ended());
      await settleDb();
      expect(utils.queryByTestId("viewer-motion-clip")).toBeNull();
    });

    it("plays while the photo is held", async () => {
      const { client } = serverWith(DETAIL);
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await settleDb();

      fireEvent(utils.getByTestId("viewer-image-hashA"), "longPress");
      await settleDb();
      expect(utils.getByTestId("viewer-motion-clip")).toBeTruthy();

      fireEvent(utils.getByTestId("viewer-image-hashA"), "pressOut");
      await settleDb();
      expect(utils.queryByTestId("viewer-motion-clip")).toBeNull();
    });

    it("needs a connection to play", async () => {
      globalThis.__mockNetworkConnected = false;
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db);
      await settleDb();
      expect(utils.getByTestId("viewer-motion")).toBeDisabled();
      fireEvent(utils.getByTestId("viewer-image-hashA"), "longPress");
      await settleDb();
      expect(utils.queryByTestId("viewer-motion-clip")).toBeNull();
    });

    it("plays a photo whose details carry an embedded clip", async () => {
      await t.db.run(`UPDATE remote_photo SET type = 'image' WHERE id = '${PHOTO_ID}'`);
      const { client } = serverWith({ ...DETAIL, embedded_media: [{ id: "clip", type: "video" }] });
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await waitFor(() => expect(utils.getByTestId("viewer-motion")).toBeTruthy());
    });

    it("has no Live button for a still photo", async () => {
      await t.db.run(`UPDATE remote_photo SET type = 'image' WHERE id = '${PHOTO_ID}'`);
      const { client } = serverWith(DETAIL);
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await settleDb();
      expect(utils.queryByTestId("viewer-motion")).toBeNull();
    });
  });

  describe("saving an edited photo", () => {
    const edited = (rendition: string) => ({
      ...DETAIL,
      edit: { version: 3, rendition, width: 4032, height: 3024 },
    });

    it("offers the edited picture and the original, and saves the original file", async () => {
      const { client } = serverWith(edited("ready"));
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-more"));
      await waitFor(() => expect(utils.getByTestId("viewer-menu-save-edited")).toBeTruthy());
      expect(utils.queryByTestId("viewer-menu-save")).toBeNull();

      fireEvent.press(utils.getByTestId("viewer-menu-save-original"));

      await waitFor(() =>
        expect(mockDownloadAsync.mock.lastCall?.[0]).toBe("https://test.local/media/photos/hashA?original=1")
      );
      await waitFor(() => expect(mockSaveToLibraryAsync).toHaveBeenCalled());
    });

    it("saves the edited picture by its version", async () => {
      const { client } = serverWith(edited("ready"));
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-more"));
      await waitFor(() => expect(utils.getByTestId("viewer-menu-save-edited")).toBeTruthy());
      fireEvent.press(utils.getByTestId("viewer-menu-save-edited"));
      await waitFor(() => expect(mockDownloadAsync.mock.lastCall?.[0]).toBe("https://test.local/media/photos/hashA?v=3"));
    });

    it("says why the edited picture cannot be saved yet", async () => {
      const { client } = serverWith(edited("pending"));
      const utils = await renderWithDb(<PhotoViewerScreen />, t.db, client);
      await settleDb();
      fireEvent.press(utils.getByTestId("viewer-more"));
      await waitFor(() => expect(utils.getByTestId("viewer-menu-save-edited")).toBeDisabled());
      expect(utils.getByText("The edited photo is still being made")).toBeTruthy();
    });
  });
});
