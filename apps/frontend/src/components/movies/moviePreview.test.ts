import { describe, expect, it } from "vitest";
import { moviePreview } from "./moviePreview";

describe("moviePreview", () => {
  it("marks a video cover, whose square thumbnail is a clip and not a picture", () => {
    const covers = [{ image_hash: "v1", thumbnail_version: 2, type: "video" }];
    expect(moviePreview({ id: "m1", title: "Sea", clip_count: 3, covers })).toEqual({
      id: "m1",
      title: "Sea",
      photoCount: 3,
      coverUrl: "v1",
      isVideo: true,
      linkTo: "/movies/m1",
    });
    const photo = moviePreview({
      id: "m2",
      title: "Sun",
      clip_count: 1,
      covers: [{ image_hash: "p1", thumbnail_version: 1, type: "image" }],
    });
    expect(photo.isVideo).toBe(false);
  });
});
