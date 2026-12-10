import type { UserAlbum } from "@librephotos/api-client";
import { recipientsOf } from "@/features/sharing/unsharePhotos";
import { albumMembers, contributedCount, isLinkExpired, isServerUrl, ownsAlbum, publicAlbumUrl, serverLinkUrl, SLUG_PATTERN, stillThumbnailUrl } from "./sharing";

const BEN = { id: 2, username: "ben", first_name: "Ben", last_name: "" };
const ANA = { id: 3, username: "ana", first_name: "", last_name: "" };

const ALBUM: UserAlbum = {
  id: 5,
  title: "Zoo",
  owner: { id: 1, username: "me", first_name: "Me", last_name: "" },
  shared_to: [BEN, ANA],
  locked: false,
  date: "2026-01-01",
  location: null,
  grouped_photos: [],
  collection_ids: [],
  members: [{ user: BEN, role: "contributor", photo_count: 4 }],
};

describe("sharing helpers", () => {
  it("reads members with roles, an older server's recipients as viewers", () => {
    expect(albumMembers(ALBUM).map((m) => [m.user.id, m.role])).toEqual([
      [ANA.id, "viewer"],
      [BEN.id, "contributor"],
    ]);
    expect(contributedCount(ALBUM, 2)).toBe(4);
    expect(contributedCount(ALBUM, 3)).toBe(0);
  });

  it("tells an album the user owns, by role or by owner on an older server", () => {
    expect(ownsAlbum({ ...ALBUM, my_role: "owner" }, 2)).toBe(true);
    expect(ownsAlbum({ ...ALBUM, my_role: "contributor" }, 1)).toBe(false);
    expect(ownsAlbum(ALBUM, 1)).toBe(true);
    expect(ownsAlbum(ALBUM, 2)).toBe(false);
    expect(ownsAlbum(ALBUM, null)).toBe(false);
  });

  it("builds public addresses", () => {
    expect(publicAlbumUrl("https://x.test", "zoo")).toBe("https://x.test/public/s/zoo");
    expect(serverLinkUrl("https://x.test", "/public/p/a")).toBe("https://x.test/public/p/a");
    expect(serverLinkUrl("https://x.test", "https://y.test/p")).toBe("https://y.test/p");
  });

  it("uses a still for a video's thumbnail", () => {
    expect(stillThumbnailUrl("https://x.test", "h", true)).toBe("https://x.test/media/thumbnails_big/h");
    expect(stillThumbnailUrl("https://x.test", "h", false)).toBe("https://x.test/media/square_thumbnails/h");
    expect(stillThumbnailUrl("https://x.test", "h", undefined)).toBe("https://x.test/media/square_thumbnails/h");
  });

  it("knows which addresses are the server's own", () => {
    expect(isServerUrl("https://x.test/", "https://x.test/media/faces/1.jpg")).toBe(true);
    expect(isServerUrl("https://x.test", "https://x.test.evil/p")).toBe(false);
    expect(isServerUrl("https://x.test", "https://y.test/p")).toBe(false);
    expect(isServerUrl("", "https://y.test/p")).toBe(false);
  });

  it("tells expired links and valid slugs", () => {
    const now = Date.parse("2026-12-07T00:00:00Z");
    expect(isLinkExpired("2026-12-06T00:00:00Z", now)).toBe(true);
    expect(isLinkExpired("2026-12-08T00:00:00Z", now)).toBe(false);
    expect(isLinkExpired(null, now)).toBe(false);
    expect(SLUG_PATTERN.test("summer-2026")).toBe(true);
    expect(SLUG_PATTERN.test("Summer_2026")).toBe(true);
    expect(SLUG_PATTERN.test("ab")).toBe(true);
    expect(SLUG_PATTERN.test("")).toBe(false);
    expect(SLUG_PATTERN.test("a b")).toBe(false);
    expect(SLUG_PATTERN.test("x".repeat(65))).toBe(false);
  });

  it("finds the recipients of the selected photos once each", () => {
    const pig = (hash: string) => ({ id: `id-${hash}`, image_hash: hash, aspectRatio: 1 });
    const rows = [
      { user_id: 2, user: BEN, photo: pig("a") },
      { user_id: 3, user: ANA, photo: pig("a") },
      { user_id: 2, user: BEN, photo: pig("b") },
      { user_id: 3, user: ANA, photo: pig("c") },
    ];
    expect(recipientsOf(rows, ["a", "b"]).map((u) => u.id)).toEqual([2, 3]);
    expect(recipientsOf(rows, ["b"]).map((u) => u.id)).toEqual([2]);
  });
});
