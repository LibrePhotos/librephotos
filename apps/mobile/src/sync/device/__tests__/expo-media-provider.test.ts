import { createExpoMediaProvider } from "../expo-media-provider";

type NativeAsset = { id: string; creationTime: number; modificationTime: number; mediaType: string; albumId?: string };
type Page = { assets: NativeAsset[]; endCursor: string; hasNextPage: boolean; totalCount: number };
type AssetQuery = { album?: string; after?: string; createdAfter?: number; createdBefore?: number };

const mockPlatform = { OS: "ios", Version: 36 };
const mockGrantedAndroid = new Set<string>();
const mockContentUri = jest.fn<Promise<string>, [string]>();
const mockGetAssets = jest.fn<Promise<Page>, [AssetQuery]>();
const mockGetAlbums = jest.fn<Promise<{ id: string }[]>, []>();
const mockGetPermissions = jest.fn<Promise<{ granted: boolean; canAskAgain: boolean; accessPrivileges: string }>, [boolean?, string[]?]>();
const mockRequestPermissions = jest.fn<Promise<{ granted: boolean; canAskAgain: boolean; accessPrivileges: string }>, [boolean?, string[]?]>();
const mockCreationTime = jest.fn<Promise<number | null>, [string]>();
const mockAlbumsOf = jest.fn<Promise<{ id: string }[]>, [string]>();
const mockAlbumTitle = jest.fn<Promise<string>, [string]>();

jest.mock("react-native", () => ({
  Platform: {
    get OS() {
      return mockPlatform.OS;
    },
    get Version() {
      return mockPlatform.Version;
    },
  },
  PermissionsAndroid: { check: async (permission: string) => mockGrantedAndroid.has(permission) },
}));
jest.mock("expo-media-library/legacy", () => ({
  MediaType: { photo: "photo", video: "video" },
  SortBy: { creationTime: "creationTime" },
  getAssetContentUriAsync: (id: string) => mockContentUri(id),
  getAssetsAsync: (query: AssetQuery) => mockGetAssets(query),
  getAlbumsAsync: () => mockGetAlbums(),
  getPermissionsAsync: (writeOnly?: boolean, granular?: string[]) => mockGetPermissions(writeOnly, granular),
  requestPermissionsAsync: (writeOnly?: boolean, granular?: string[]) => mockRequestPermissions(writeOnly, granular),
}));
class NextAsset {
  constructor(private readonly id: string) {}
  getCreationTime() {
    return mockCreationTime(this.id);
  }
  getAlbums() {
    return mockAlbumsOf(this.id);
  }
}
class NextAlbum {
  constructor(private readonly id: string) {}
  getTitle() {
    return mockAlbumTitle(this.id);
  }
}
const nextObjects = jest.fn(async () => ({ Asset: NextAsset, Album: NextAlbum }));

const photo = (id: string, over: Partial<NativeAsset> = {}): NativeAsset => ({
  id,
  creationTime: 5_000,
  modificationTime: 6_000,
  mediaType: "photo",
  ...over,
});
const page = (assets: NativeAsset[], hasNextPage = false): Page => ({
  assets,
  endCursor: assets.at(-1)?.id ?? "",
  hasNextPage,
  totalCount: assets.length,
});
const notFound = () => Object.assign(new Error("Asset not found"), { code: "ERR_ASSET_NOT_FOUND" });

beforeEach(() => {
  for (const mock of [mockContentUri, mockGetAssets, mockGetAlbums, mockGetPermissions, mockRequestPermissions]) mock.mockReset();
  for (const mock of [mockCreationTime, mockAlbumsOf, mockAlbumTitle]) mock.mockReset();
  mockGetPermissions.mockResolvedValue({ granted: true, canAskAgain: true, accessPrivileges: "all" });
});

describe("where a photo is, on Android", () => {
  const provider = createExpoMediaProvider(nextObjects);
  beforeEach(() => {
    mockPlatform.OS = "android";
    mockContentUri.mockResolvedValue("content://media/external/images/media/12");
    mockCreationTime.mockResolvedValue(5_000);
    mockAlbumsOf.mockResolvedValue([{ id: "-77" }]);
    mockGetAssets.mockResolvedValue(page([photo("12")]));
  });

  it("names the one album the photo is in, without reading its EXIF", async () => {
    expect(await provider.locate("12", ["-77", "-88"])).toMatchObject({
      inLibrary: true,
      albumIds: ["-77"],
      asset: { id: "12", modificationTime: 6_000 },
    });
    expect(mockAlbumsOf).toHaveBeenCalledWith("content://media/external/images/media/12");
    expect((await provider.locate("12", ["-88"]))?.albumIds).toEqual([]);
  });

  it("finds a photo without a creation time, but not its details", async () => {
    mockCreationTime.mockResolvedValue(null);
    expect(await provider.locate("12", ["-77"])).toEqual({ asset: null, inLibrary: true, albumIds: ["-77"] });
  });

  it("says a photo the library does not know is gone", async () => {
    mockContentUri.mockRejectedValue(notFound());
    expect(await provider.locate("12", ["-77"])).toBeNull();
  });

  it("passes an error on instead of calling the photo gone", async () => {
    mockContentUri.mockRejectedValue(new Error("need READ_EXTERNAL_STORAGE permission"));
    await expect(provider.locate("12", ["-77"])).rejects.toThrow("permission");
    mockContentUri.mockResolvedValue("content://media/external/images/media/12");
    mockAlbumsOf.mockRejectedValue(new Error("query failed"));
    await expect(provider.locate("12", ["-77"])).rejects.toThrow("query failed");
  });
});

describe("where a photo is, on iOS", () => {
  const provider = createExpoMediaProvider(nextObjects);
  beforeEach(() => {
    mockPlatform.OS = "ios";
    mockCreationTime.mockResolvedValue(5_000);
    mockAlbumsOf.mockResolvedValue([{ id: "trip" }, { id: "private" }]);
  });

  it("looks for the photo at the creation time it has now, over every page", async () => {
    mockGetAssets.mockResolvedValueOnce(page([photo("x1")], true)).mockResolvedValueOnce(page([photo("a1")]));
    expect(await provider.locate("a1", ["private"])).toMatchObject({
      inLibrary: true,
      albumIds: ["private"],
      asset: { id: "a1" },
    });
    expect(mockCreationTime).toHaveBeenCalledWith("ph://a1");
    expect(mockGetAssets.mock.calls.map(([q]) => [q.createdAfter, q.createdBefore, q.after])).toEqual([
      [4_999, 5_001, undefined],
      [4_999, 5_001, "x1"],
    ]);
  });

  it("says a hidden photo is out of the library but still in its album", async () => {
    mockGetAssets.mockResolvedValue(page([]));
    expect(await provider.locate("a1", ["private"])).toEqual({ asset: null, inLibrary: false, albumIds: ["private"] });
  });

  it("says a photo the library does not know is gone", async () => {
    mockCreationTime.mockRejectedValue(notFound());
    expect(await provider.locate("a1", ["private"])).toBeNull();
  });

  it("passes any other error on", async () => {
    mockCreationTime.mockRejectedValue(new Error("permission missing"));
    await expect(provider.locate("a1", ["private"])).rejects.toThrow("permission missing");
  });

  it("rejects, so nothing is called gone, when the native objects cannot be loaded", async () => {
    nextObjects.mockRejectedValueOnce(new Error("native module missing"));
    await expect(provider.locate("a1", ["private"])).rejects.toThrow("native module missing");
  });

  it("does not claim to know the albums while only selected photos are shown", async () => {
    mockGetPermissions.mockResolvedValue({ granted: true, canAskAgain: true, accessPrivileges: "limited" });
    mockGetAssets.mockResolvedValue(page([photo("a1")]));
    expect((await provider.locate("a1", ["private"]))?.albumIds).toBeNull();
    expect(mockAlbumsOf).not.toHaveBeenCalled();
  });

  it("rejects a page of an album that is gone, which iOS fills from the whole library", async () => {
    mockGetAssets.mockResolvedValue(page([photo("a1"), photo("a2")]));
    mockAlbumTitle.mockRejectedValue(new Error("no such album"));
    mockGetAlbums.mockResolvedValue([{ id: "trip" }]);
    await expect(provider.getAssets({ albumId: "deleted", first: 100 })).rejects.toThrow("album was deleted");
    expect((await provider.getAssets({ albumId: "trip", first: 100 })).assets).toHaveLength(2);
  });
});

describe("whether an album is gone", () => {
  const provider = createExpoMediaProvider(nextObjects);

  it("asks iOS for the album itself and its list before calling it gone", async () => {
    mockPlatform.OS = "ios";
    mockAlbumTitle.mockResolvedValue("Private");
    expect(await provider.albumGone("private")).toBe(false);

    mockAlbumTitle.mockRejectedValue(new Error("not found"));
    mockGetAlbums.mockResolvedValue([{ id: "trip" }]);
    expect(await provider.albumGone("private")).toBe(true);

    mockGetAlbums.mockRejectedValue(new Error("photo library busy"));
    await expect(provider.albumGone("private")).rejects.toThrow("busy");
  });

  it("calls an Android album gone once it holds no photo or video", async () => {
    mockPlatform.OS = "android";
    mockGetAssets.mockResolvedValue(page([photo("12")]));
    expect(await provider.albumGone("-77")).toBe(false);
    expect(mockGetAssets).toHaveBeenLastCalledWith(expect.objectContaining({ album: "-77", first: 1 }));

    mockGetAssets.mockResolvedValue(page([]));
    expect(await provider.albumGone("-77")).toBe(true);

    mockGetAssets.mockRejectedValue(new Error("query failed"));
    await expect(provider.albumGone("-77")).rejects.toThrow("query failed");
  });
});

describe("photo access", () => {
  const provider = createExpoMediaProvider(nextObjects);

  it("asks only for photos and videos, never for audio", async () => {
    mockRequestPermissions.mockResolvedValue({ granted: true, canAskAgain: true, accessPrivileges: "all" });
    await provider.getPermissions();
    await provider.requestPermissions();
    expect(mockGetPermissions).toHaveBeenCalledWith(false, ["photo", "video"]);
    expect(mockRequestPermissions).toHaveBeenCalledWith(false, ["photo", "video"]);
  });
});

describe("photo access on Android without the photos' location", () => {
  const provider = createExpoMediaProvider(nextObjects);
  beforeEach(() => {
    mockPlatform.OS = "android";
    mockGrantedAndroid.clear();
    mockGetPermissions.mockResolvedValue({ granted: false, canAskAgain: true, accessPrivileges: "none" });
  });
  afterEach(() => {
    mockPlatform.OS = "ios";
  });

  it("still has all photos when they are allowed and only the location is not", async () => {
    mockGrantedAndroid.add("android.permission.READ_MEDIA_IMAGES").add("android.permission.READ_MEDIA_VIDEO");
    expect(await provider.getPermissions()).toEqual({ granted: true, canAskAgain: true, accessPrivileges: "all", location: false });
  });

  it("has no access when photos are not allowed either", async () => {
    expect(await provider.getPermissions()).toEqual({ granted: false, canAskAgain: true, accessPrivileges: "none", location: false });
  });

  it("takes the phone's answer when the location is allowed", async () => {
    mockGrantedAndroid.add("android.permission.ACCESS_MEDIA_LOCATION");
    mockGetPermissions.mockResolvedValue({ granted: true, canAskAgain: true, accessPrivileges: "all" });
    expect(await provider.getPermissions()).toEqual({ granted: true, canAskAgain: true, accessPrivileges: "all", location: true });
  });
});
