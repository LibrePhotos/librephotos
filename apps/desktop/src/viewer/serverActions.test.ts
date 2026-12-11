import { Media } from "@librephotos/api-client/core";
import { describe, expect, it, vi } from "vitest";

vi.mock("../server/session", () => ({
  onSessionChange: () => () => undefined,
  serverUrl: () => "http://h:8000",
  signedInUser: () => 3,
}));
vi.mock("../edits/serverSync", () => ({ clientFor: () => ({}) }));
vi.mock("../lib/infoCache", () => ({ errorText: String }));
vi.mock("../ipc", () => ({ remoteMediaUrl: (src: string) => src }));

const { categoryOf, linkedServerEntry, ownsPhoto, similarRefs, stackRefs, variantLabel, variantsOf } = await import("./serverActions");
const { serverEntry } = await import("./source");

const entry = serverEntry({ imageHash: "abc3", video: false, date: null }, { server: "http://h:8000", userId: 3 });

describe("serverActions", () => {
  it("links a local file to the server photo with its hash", () => {
    const linked = linkedServerEntry({ kind: "video", path: "C:/v.mp4" }, "def3", { server: "http://h:8000", userId: 3 });
    expect(linked?.server.imageHash).toBe("def3");
    expect(linked?.kind).toBe("video");
    expect(linkedServerEntry({ kind: "image", path: "C:/a.jpg" }, null, { server: "http://h:8000", userId: 3 })).toBeNull();
    expect(linkedServerEntry({ kind: "image", path: "C:/a.jpg" }, "x", { server: null, userId: 3 })).toBeNull();
  });

  it("owns a photo only while its own account is signed in", () => {
    expect(ownsPhoto(entry, { owner: { id: 3, username: "a", first_name: "", last_name: "" } })).toBe(true);
    expect(ownsPhoto(entry, { owner: { id: 4, username: "b", first_name: "", last_name: "" } })).toBe(false);
    const other = serverEntry({ imageHash: "abc4", video: false, date: null }, { server: "http://h:8000", userId: 4 });
    expect(ownsPhoto(other, { owner: { id: 4, username: "b", first_name: "", last_name: "" } })).toBe(false);
  });

  it("lists the similar photos without the photo itself", () => {
    const refs = similarRefs({
      image_hash: "a",
      similar_photos: [
        { image_hash: "a", type: Media.IMAGE },
        { image_hash: "b", type: Media.VIDEO },
        { image_hash: "c", type: Media.IMAGE },
      ],
    });
    expect(refs).toEqual([
      { imageHash: "b", video: true, date: null },
      { imageHash: "c", video: false, date: null },
    ]);
  });

  it("opens a stack's photos in its order", () => {
    const photo = (id: string) => ({ id, image_hash: `h${id}`, is_primary: id === "1", thumbnail_url: null, size: null, width: null, height: null });
    const refs = stackRefs({ id: "s", type: "burst", type_display: "Burst", photo_count: 2, is_primary: false, photos: [photo("1"), photo("2")] });
    expect(refs.map(r => r.imageHash)).toEqual(["h1", "h2"]);
  });

  it("tells file variants from duplicates", () => {
    const v = variantsOf({
      image_path: ["/p/IMG_1.JPG", "/p/IMG_1.CR3", "/q/IMG_1 copy.JPG"],
      file_variants: [
        { hash: "1", path: "/p/IMG_1.JPG", type: "image", type_id: 1, is_main: true, filename: "IMG_1.JPG" },
        { hash: "2", path: "/p/IMG_1.CR3", type: "raw", type_id: 2, is_main: false, filename: null },
      ],
    });
    expect(v.formats.map(f => f.hash)).toEqual(["2"]);
    expect(v.duplicates).toEqual(["/q/IMG_1 copy.JPG"]);
    expect(variantLabel({ type: "raw" })).toBe("RAW");
    expect(variantLabel({ type: Media.IMAGE })).toBe("JPG");
  });

  it("names the category the way the server flags it", () => {
    expect(categoryOf({ is_screenshot: true, is_document: true })).toBe("screenshot");
    expect(categoryOf({ is_screenshot: false, is_document: true })).toBe("document");
    expect(categoryOf({ is_screenshot: false, is_document: false })).toBe("photo");
  });
});
