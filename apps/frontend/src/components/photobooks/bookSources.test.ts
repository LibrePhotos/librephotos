import { Media, PigPhoto } from "@librephotos/api-client";
import { beforeAll, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { bookPhotos, bookRefusal } from "./bookSources";

const photo = (id: number, patch: Partial<PigPhoto> = {}): PigPhoto =>
  PigPhoto.parse({
    id: `4f1c2d3e-0000-4000-8000-${String(id).padStart(12, "0")}`,
    image_hash: `h${id}`,
    aspectRatio: 1.5,
    ...patch,
  });

const owner = (id: number) => ({ id, username: `u${id}`, first_name: "", last_name: "" });

describe("bookPhotos", () => {
  it("keeps the user's own photos and drops videos, other people's photos and placeholders", () => {
    const items = [
      photo(1, { owner: owner(7) }),
      photo(2, { owner: owner(8) }),
      photo(3, { owner: owner(7), type: Media.VIDEO }),
      photo(4),
      photo(5, { owner: owner(7), isTemp: true }),
      photo(6, { owner: owner(7), type: Media.MOTION_PHOTO }),
    ];
    expect(bookPhotos(items, 7).map(item => item.image_hash)).toEqual(["h1", "h4", "h6"]);
  });
});

describe("bookRefusal", () => {
  beforeAll(async () => {
    await i18n.changeLanguage("en");
  });

  it("asks to pick photos one by one after select all", () => {
    expect(bookRefusal(true, 10, i18n.t)).toBe("Pick the photos one by one");
  });

  it("says why when nothing is left", () => {
    expect(bookRefusal(false, 0, i18n.t)).toBe("Only your own photos, no videos");
  });

  it("refuses more photos than the server takes at once", () => {
    expect(bookRefusal(false, 501, i18n.t)).toBe("At most 500 photos");
    expect(bookRefusal(false, 500, i18n.t)).toBe(false);
  });
});
