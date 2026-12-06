/**
 * @jest-environment node
 *
 * The regression guard for the "Preparing photos" bug: hashing must never ask
 * expo-media-library for a network download.
 *
 * On an iPhone with iCloud Photos + "Optimise iPhone Storage", asking with
 * `shouldDownloadFromNetwork: true` — the old code, and the module default —
 * made every hash pull a multi-megabyte original down the wire first, at ~1.8 s
 * per photo. Nothing in the pure pipeline can catch that, because the whole
 * difference lives in one options object passed to a native module. So this
 * suite mocks the native modules and asserts on the arguments.
 */
import type { AssetHashResult } from "../types";
import { createExpoAssetHasher } from "../expo-asset-hasher";

// `mock`-prefixed so jest's hoisted factories may reference them.
const mockGetAssetInfoAsync = jest.fn<Promise<unknown>, [id: string, options: { shouldDownloadFromNetwork: boolean }]>();
const mockGetInfoAsync = jest.fn<Promise<unknown>, [uri: string, options: { md5: boolean }]>();

// The factories run when the import above loads the hasher, before the mocks
// are initialised, so they only reach the mocks once a test calls through.
jest.mock("expo-media-library/legacy", () => ({
  getAssetInfoAsync: (id: string, options: { shouldDownloadFromNetwork: boolean }) =>
    mockGetAssetInfoAsync(id, options),
}));
jest.mock("expo-file-system/legacy", () => ({
  getInfoAsync: (uri: string, options: { md5: boolean }) => mockGetInfoAsync(uri, options),
}));
const mockPlatform = { OS: "ios" };
jest.mock("react-native", () => ({
  Platform: {
    get OS() {
      return mockPlatform.OS;
    },
  },
}));
const mockStreamed = { opened: [] as string[], md5: "streamed" as string | null };
jest.mock("expo-file-system", () => ({
  File: class {
    exists: boolean;
    md5: string | null;
    constructor(uri: string) {
      mockStreamed.opened.push(uri);
      this.exists = mockStreamed.md5 != null;
      this.md5 = mockStreamed.md5;
    }
  },
}));

const photo = (id = "a1", uri = `ph://${id}`) => ({ id, uri, type: "image" as const });

/** The options every call must carry to stay off the network. */
const NO_NETWORK = { shouldDownloadFromNetwork: false };

beforeEach(() => {
  mockGetAssetInfoAsync.mockReset();
  mockGetInfoAsync.mockReset();
  mockPlatform.OS = "ios";
  mockStreamed.opened = [];
  mockStreamed.md5 = "streamed";
});

describe("createExpoAssetHasher().hash", () => {
  it("never allows a network download, and hashes a local asset at full speed", async () => {
    mockGetAssetInfoAsync.mockResolvedValue({ localUri: "file:///DCIM/a1.jpg" });
    mockGetInfoAsync.mockResolvedValue({ exists: true, md5: "deadbeef" });

    const result = await createExpoAssetHasher().hash(photo());

    expect(mockGetAssetInfoAsync).toHaveBeenCalledTimes(1);
    expect(mockGetAssetInfoAsync).toHaveBeenCalledWith("a1", NO_NETWORK);
    expect(mockGetInfoAsync).toHaveBeenCalledWith("file:///DCIM/a1.jpg", { md5: true });
    expect(result).toEqual<AssetHashResult>({ status: "hashed", md5: "deadbeef" });
  });

  it("classifies an iCloud-only asset as remote WITHOUT reading any bytes", async () => {
    // What iOS answers for an asset that is not on the device: no uri, and the
    // isNetworkAsset flag that only a no-network request populates.
    mockGetAssetInfoAsync.mockResolvedValue({ isNetworkAsset: true });

    const result = await createExpoAssetHasher().hash(photo());

    expect(result).toEqual<AssetHashResult>({ status: "remote" });
    // The whole point: no bytes were touched, so nothing was downloaded.
    expect(mockGetInfoAsync).not.toHaveBeenCalled();
  });

  it("calls unreadable-but-local assets unavailable, not remote", async () => {
    mockGetAssetInfoAsync.mockResolvedValue({ isNetworkAsset: false });
    expect(await createExpoAssetHasher().hash(photo())).toEqual<AssetHashResult>({
      status: "unavailable",
    });
  });

  it("prefers deferral when the platform does not report isNetworkAsset", async () => {
    // Deferral is recoverable; a permanent skip is not. An unknown answer with
    // no uri therefore parks rather than writes the asset off.
    mockGetAssetInfoAsync.mockResolvedValue({});
    expect(await createExpoAssetHasher().hash(photo())).toEqual<AssetHashResult>({ status: "remote" });
  });

  it("skips the media-library round trip entirely for a directly readable uri", async () => {
    mockGetInfoAsync.mockResolvedValue({ exists: true, md5: "cafe" });

    const result = await createExpoAssetHasher().hash(photo("a1", "file:///storage/a1.jpg"));

    expect(mockGetAssetInfoAsync).not.toHaveBeenCalled();
    expect(result).toEqual<AssetHashResult>({ status: "hashed", md5: "cafe" });
  });

  it("reports a missing file as unavailable rather than a bogus hash", async () => {
    mockGetAssetInfoAsync.mockResolvedValue({ localUri: "file:///gone.jpg" });
    mockGetInfoAsync.mockResolvedValue({ exists: false });
    expect(await createExpoAssetHasher().hash(photo())).toEqual<AssetHashResult>({
      status: "unavailable",
    });
  });
});

describe("createExpoAssetHasher().materialize", () => {
  it("is the one call that may download, and returns the md5 of what it fetched", async () => {
    mockGetAssetInfoAsync.mockResolvedValue({ localUri: "file:///tmp/a1.jpg" });
    mockGetInfoAsync.mockResolvedValue({ exists: true, md5: "fetched-md5" });

    const result = await createExpoAssetHasher().materialize(photo());

    expect(mockGetAssetInfoAsync).toHaveBeenCalledWith("a1", { shouldDownloadFromNetwork: true });
    // uri + md5 together are what let the upload path spend one download.
    expect(result).toEqual({ uri: "file:///tmp/a1.jpg", md5: "fetched-md5" });
  });

  it("returns null when the original cannot be brought down", async () => {
    mockGetAssetInfoAsync.mockResolvedValue({});
    expect(await createExpoAssetHasher().materialize(photo())).toBeNull();
    expect(mockGetInfoAsync).not.toHaveBeenCalled();
  });
});

describe("createExpoAssetHasher().materialize for a video", () => {
  const video = { id: "v1", uri: "ph://v1", type: "video" as const };

  it("checksums a video on iOS in a stream, never by loading the whole file", async () => {
    mockGetAssetInfoAsync.mockResolvedValue({ localUri: "file:///DCIM/v1.mov" });

    const result = await createExpoAssetHasher().materialize(video);

    expect(mockStreamed.opened).toEqual(["file:///DCIM/v1.mov"]);
    expect(mockGetInfoAsync).not.toHaveBeenCalled();
    expect(result).toEqual({ uri: "file:///DCIM/v1.mov", md5: "streamed" });
  });

  it("returns null when the video is gone", async () => {
    mockGetAssetInfoAsync.mockResolvedValue({ localUri: "file:///DCIM/v1.mov" });
    mockStreamed.md5 = null;

    expect(await createExpoAssetHasher().materialize(video)).toBeNull();
  });

  it("keeps the asynchronous checksum on Android, which already streams", async () => {
    mockPlatform.OS = "android";
    mockGetInfoAsync.mockResolvedValue({ exists: true, md5: "async" });

    const result = await createExpoAssetHasher().materialize({ id: "v1", uri: "file:///v1.mp4", type: "video" });

    expect(mockStreamed.opened).toEqual([]);
    expect(result).toEqual({ uri: "file:///v1.mp4", md5: "async" });
  });
});
