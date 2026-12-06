import { describe, expect, it } from "vitest";
import { shareAddress } from "../../api_client/urls";
import { slideshowPhotoLink } from "./slideshowPhotoLink";

const args = {
  photoId: "photo-one",
  imageHash: "hash-one",
  currentUrl: "/photos?photo=photo-one",
};

describe("slideshowPhotoLink", () => {
  it("uses the canonical public album link for a public album slideshow", () => {
    const link = slideshowPhotoLink({
      ...args,
      isPublic: true,
      publicAlbumSlug: "porto",
      currentUrl: "/public/s/porto?slideshow=1&photo=photo-one",
    });

    expect(link).toBe(`${shareAddress}/public/s/porto?photo=photo-one`);
  });

  it("keeps a public page's own address, without starting its slideshow on the phone", () => {
    const link = slideshowPhotoLink({
      ...args,
      isPublic: true,
      currentUrl: "/public/maya?slideshow=1&owner=maya&photo=before",
    });

    expect(link).toBe(`${shareAddress}/public/maya?owner=maya&photo=photo-one`);
  });

  it("links a signed-in slideshow to the photo page", () => {
    const link = slideshowPhotoLink({ ...args, isPublic: false });

    expect(link).toBe(`${shareAddress}/photo/hash-one`);
  });
});
