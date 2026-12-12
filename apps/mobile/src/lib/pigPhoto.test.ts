import { PigPhoto } from "@librephotos/api-client";
import { rowToItem } from "@/features/timeline/useMirrorTimeline";
import { pigPhotoToItem } from "./pigPhoto";

const pig = (extra: Record<string, unknown>) =>
  PigPhoto.parse({
    id: "11111111-1111-4111-8111-111111111111",
    image_hash: "h1",
    aspectRatio: 1,
    ...extra,
  });

describe("the owner on a grid tile", () => {
  it("comes from the server's photo, and stays unknown when the server leaves it out", () => {
    const owner = { id: 7, username: "ana", first_name: "", last_name: "" };
    expect(pigPhotoToItem(pig({ owner })).ownerId).toBe(7);
    expect(pigPhotoToItem(pig({})).ownerId).toBeUndefined();
  });

  it("comes from the mirror's row on the timeline; a camera-roll photo has none", () => {
    const row = {
      remote_id: "p1",
      local_id: null,
      timestamp: 1,
      type: "image",
      aspect_ratio: 1,
      is_favorite: 0,
      bucket_day: "2026-12-07",
      image_hash: "h1",
      local_uri: null,
      dominant_color: null,
      thumbhash: null,
      processing: 0,
      owner_id: 3,
      video_length_ms: null,
    };
    expect(rowToItem(row).ownerId).toBe(3);
    expect(rowToItem({ ...row, remote_id: null, local_id: "l1", owner_id: null }).ownerId).toBeUndefined();
  });
});

describe("the marks on an online grid tile", () => {
  it("carries the video length, the RAW file and the rating the server sends", () => {
    const item = pigPhotoToItem(pig({ type: "video", video_length: "15", rating: 4, has_raw_variant: false }));
    expect(item.durationMs).toBe(15000);
    expect(item.rating).toBe(4);
    expect(pigPhotoToItem(pig({ has_raw_variant: true })).isRaw).toBe(true);
  });
});

describe("the blur on an online grid tile", () => {
  it("is the server's ThumbHash, and missing from a server that sends none", () => {
    expect(pigPhotoToItem(pig({ thumbhash: "sky" })).thumbhash).toBe("sky");
    expect(pigPhotoToItem(pig({})).thumbhash).toBeNull();
  });
});
