/** Saving a media file: the name the app chose, with the extension of the bytes the server sent. */
import { afterEach, describe, expect, it, vi } from "vitest";

const stubs = vi.hoisted(() => ({
  fetchMedia: vi.fn<(url: string) => Promise<Response>>(),
  probeMedia: vi.fn<(url: string) => Promise<{ status: number }>>(),
}));
vi.mock("./mediaUrl", () => ({ fetchMedia: stubs.fetchMedia, probeMedia: stubs.probeMedia }));

const { saveMediaFile, savedFileName } = await import("./saveMedia");
const { FilesNotFoundError, savePhotoFile } = await import("./savePhotoFile");
const { ApiError } = await import("../apiError");

function recordDownloads() {
  const downloads: [string, string][] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push([this.download, this.getAttribute("href") ?? ""]);
  });
  return downloads;
}

afterEach(() => {
  vi.restoreAllMocks();
  stubs.fetchMedia.mockReset();
  stubs.probeMedia.mockReset();
});

describe("savedFileName", () => {
  it("keeps a name whose extension fits the bytes", () => {
    expect(savedFileName("IMG_1.JPG", "image/jpeg")).toBe("IMG_1.JPG");
    expect(savedFileName("beach-edited.jpg", "image/jpeg; charset=binary")).toBe("beach-edited.jpg");
    expect(savedFileName("IMG_1.CR2", "image/x-dcraw")).toBe("IMG_1.CR2");
    expect(savedFileName("photos.zip", "application/x-zip-compressed")).toBe("photos.zip");
  });

  it("gives JPEG bytes a JPEG name: an edited photo under its RAW's name, or a hash", () => {
    expect(savedFileName("IMG_1.CR2", "image/jpeg")).toBe("IMG_1.jpg");
    expect(savedFileName("3f2a9c0d1e", "image/jpeg")).toBe("3f2a9c0d1e.jpg");
    expect(savedFileName("trip.2024 final", "image/jpeg")).toBe("trip.2024 final.jpg");
  });

  it("leaves the name alone without a type it knows", () => {
    expect(savedFileName("3f2a9c0d1e", null)).toBe("3f2a9c0d1e");
    expect(savedFileName("3f2a9c0d1e", "application/octet-stream")).toBe("3f2a9c0d1e");
  });
});

describe("saveMediaFile", () => {
  it("saves under the chosen name, its extension following the answer's type", async () => {
    stubs.fetchMedia.mockResolvedValue(new Response(new Blob(["x"]), { headers: { "Content-Type": "image/jpeg" } }));
    URL.createObjectURL = () => "blob:file";
    URL.revokeObjectURL = () => {};
    const downloads = recordDownloads();
    await saveMediaFile("/media/photos/abc", "IMG_1.CR2");
    expect(downloads).toEqual([["IMG_1.jpg", "blob:file"]]);
  });
});

describe("savePhotoFile", () => {
  const video = { url: "/media/photos/v1?original=1", name: "film.mov", video: true };
  const picture = { url: "/media/photos/p1?original=1", name: "a.jpg", video: false };

  it("hands a video to the browser, without reading it into memory first", async () => {
    stubs.probeMedia.mockResolvedValue({ status: 200 });
    const downloads = recordDownloads();
    await savePhotoFile(video);
    expect(downloads).toEqual([["film.mov", "/media/photos/v1?original=1"]]);
    expect(stubs.fetchMedia).not.toHaveBeenCalled();
  });

  it("says that the file was not found, and saves nothing", async () => {
    stubs.probeMedia.mockResolvedValue({ status: 404 });
    stubs.fetchMedia.mockRejectedValue(new ApiError("gone", 404, null, picture.url));
    const downloads = recordDownloads();
    await expect(savePhotoFile(video)).rejects.toBeInstanceOf(FilesNotFoundError);
    await expect(savePhotoFile(picture)).rejects.toBeInstanceOf(FilesNotFoundError);
    expect(downloads).toEqual([]);
  });

  it("passes any other failure on as it is", async () => {
    const refused = new ApiError("refused", 403, null, picture.url);
    stubs.fetchMedia.mockRejectedValue(refused);
    await expect(savePhotoFile(picture)).rejects.toBe(refused);
  });
});
