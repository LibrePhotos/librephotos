import { PigPhoto } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { defaultBookTitle } from "./NewPhotoBookContent";

const photo = (index: number, date: string | null) =>
  PigPhoto.parse({
    id: `4f1c2d3e-0000-4000-8000-${String(index).padStart(12, "0")}`,
    image_hash: `h${index}`,
    aspectRatio: 1.5,
    date,
  });

describe("defaultBookTitle", () => {
  it("uses the album's name, also for photos without a date", () => {
    expect(defaultBookTitle({ name: "Lisbon", photos: [photo(1, null)] }, "Untitled")).toBe("Lisbon");
  });

  it("never names a book after today when no photo has a date", () => {
    expect(defaultBookTitle({ name: null, photos: [photo(1, null), photo(2, null)] }, "Untitled")).toBe("Untitled");
    expect(defaultBookTitle({ name: null, photos: [] }, "Untitled")).toBe("Untitled");
  });

  it("names a book after its photos' dates", () => {
    expect(defaultBookTitle({ name: null, photos: [photo(1, "2024-07-04T10:00:00Z")] }, "Untitled")).not.toBe(
      "Untitled"
    );
  });
});
