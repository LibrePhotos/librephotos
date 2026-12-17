import { describe, expect, it } from "vitest";
import {
  editedDownloads,
  editedFileName,
  originalFile,
  originalFileName,
  originalHref,
  photoToGiveAway,
  trimmedFileName,
} from "./editedDownloads";
import { makePhoto } from "./photoFixture.test-utils";

const photo = (path: string, edit: Parameters<typeof editedDownloads>[0]["edit"] = null) => ({
  image_path: [path],
  image_hash: "abc123",
  video: false,
  edit,
});

describe("editedDownloads", () => {
  it("names the original by its file and the edited copy after it, as a JPEG", () => {
    expect(originalFileName(photo("/photos/2024/Beach Day.HEIC"))).toBe("Beach Day.HEIC");
    expect(editedFileName(photo("C:\\photos\\niaz.jpg"))).toBe("niaz-edited.jpg");
    expect(editedFileName(photo("/photos/.hidden"))).toBe(".hidden-edited.jpg");
    expect(originalFileName({ image_path: [], image_hash: "abc123" })).toBe("abc123");
  });

  it("offers nothing extra for a photo without an edit", () => {
    expect(editedDownloads(photo("/p/a.jpg"))).toBeNull();
    expect(editedDownloads(photo("/p/a.jpg", { version: 2, rendition: "none", width: 1, height: 1 }))).toBeNull();
  });

  it("offers both files of a photo whose rendition is ready", () => {
    const downloads = editedDownloads(photo("/p/a.png", { version: 4, rendition: "ready", width: 10, height: 10 }));
    expect(downloads?.original).toEqual(originalFile(photo("/p/a.png")));
    expect(downloads?.original.name).toBe("a.png");
    expect(downloads?.original.url).toMatch(/\/media\/photos\/abc123\?original=1$/);
    const edited = downloads?.edited;
    expect(edited?.kind).toBe("ready");
    if (edited?.kind !== "ready") return;
    expect(edited.file.url).toMatch(/\/media\/photos\/abc123\?v=4$/);
    expect(edited.file.name).toBe("a-edited.jpg");
  });

  it("holds the edited download back while the rendition is pending or failed", () => {
    expect(
      editedDownloads(photo("/p/a.jpg", { version: 1, rendition: "pending", width: 1, height: 1 }))?.edited
    ).toEqual({
      kind: "pending",
    });
    expect(
      editedDownloads(photo("/p/a.jpg", { version: 1, rendition: "failed", width: 1, height: 1 }))?.edited
    ).toEqual({
      kind: "failed",
    });
  });
});

describe("originalFile", () => {
  it("is named after the main file, not after whichever path comes first", () => {
    const pair = makePhoto({
      image_path: ["/p/IMG_1.CR2", "/p/IMG_1.JPG"],
      file_variants: [
        { hash: "raw", path: "/p/IMG_1.CR2", type: "raw", type_id: 4, is_main: false, filename: "IMG_1.CR2" },
        { hash: "jpg", path: "/p/IMG_1.JPG", type: "image", type_id: 1, is_main: true, filename: "IMG_1.JPG" },
      ],
    });
    expect(originalFile(pair).name).toBe("IMG_1.JPG");
  });
});

describe("photoToGiveAway", () => {
  const edited = (rendition: "ready" | "pending" | "failed") =>
    photoToGiveAway(makePhoto({ image_path: ["/p/a.jpg"], edit: { version: 2, rendition, width: 1, height: 1 } }));

  it("is the edited picture of an edited photo, never its original", () => {
    expect(edited("ready")).toMatchObject({ kind: "ready", file: { name: "a-edited.jpg" } });
    expect(edited("pending")).toEqual({ kind: "pending" });
    expect(edited("failed")).toEqual({ kind: "failed" });
  });

  it("asks for a photo without an edit at the address that answers an edit made elsewhere", () => {
    const given = photoToGiveAway(makePhoto({ image_hash: "abc123", image_path: ["/p/a.jpg"] }));
    expect(given).toMatchObject({ kind: "ready", file: { name: "a.jpg" } });
    expect(given.kind === "ready" && given.file.url).toMatch(/\/media\/photos\/abc123$/);
  });

  it("is the trimmed cut of a trimmed video, as a video", () => {
    const trimmed = (rendition: "ready" | "pending", exact: boolean) =>
      photoToGiveAway(
        makePhoto({
          image_hash: "abc123",
          image_path: ["/p/Sea Day.mp4"],
          video: true,
          trim: { start: 2, end: 9, exact },
          edit: { version: 6, rendition, width: 1920, height: 1080 },
        })
      );
    const given = trimmed("ready", false);
    expect(given).toMatchObject({ kind: "ready", file: { name: "Sea Day-trimmed.mp4", video: true } });
    expect(given.kind === "ready" && given.file.url).toMatch(/\/media\/photos\/abc123\?v=6$/);
    expect(trimmed("pending", true)).toEqual({ kind: "pending" });
  });

  it("is the original file of a video", () => {
    const given = photoToGiveAway(makePhoto({ image_path: ["/p/film.mov"], video: true }));
    expect(given).toMatchObject({ kind: "ready", file: { name: "film.mov", video: true } });
    expect(given.kind === "ready" && given.file.url).toMatch(/\?original=1$/);
  });
});

describe("trimmedFileName", () => {
  const video = (path: string) => ({ image_path: [path], image_hash: "abc123" });

  it("keeps a container the fast cut copies into and is an MP4 otherwise", () => {
    expect(trimmedFileName(video("/p/clip.MOV"), false)).toBe("clip-trimmed.mov");
    expect(trimmedFileName(video("/p/clip.webm"), false)).toBe("clip-trimmed.webm");
    expect(trimmedFileName(video("/p/clip.m4v"), false)).toBe("clip-trimmed.mp4");
    expect(trimmedFileName(video("/p/clip.avi"), false)).toBe("clip-trimmed.mp4");
    expect(trimmedFileName(video("/p/clip.mov"), true)).toBe("clip-trimmed.mp4");
  });
});

describe("originalHref", () => {
  it("points a trimmed video's file name at its untouched original", () => {
    const href = originalHref({ image_hash: "abc123", edit: { version: 6, rendition: "ready", width: 1, height: 1 } });
    expect(href).toMatch(/\/media\/photos\/abc123\?original=1$/);
  });
});
