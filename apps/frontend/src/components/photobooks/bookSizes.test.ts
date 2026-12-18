import { beforeAll, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { bookMeta, sizeDimensions } from "./bookSizes";

describe("bookMeta", () => {
  beforeAll(async () => {
    await i18n.changeLanguage("en");
  });

  it("names a square book with its size", () => {
    expect(bookMeta({ size: "square-30", page_count: 24 }, i18n.t, "en")).toBe(
      "24 pages · Square\u00a030\u00a0×\u00a030\u00a0cm"
    );
  });

  it("names the other sizes by their name only", () => {
    expect(bookMeta({ size: "a4-landscape", page_count: 1 }, i18n.t, "en")).toBe("1 page · A4\u00a0landscape");
    expect(bookMeta({ size: "letter-landscape", page_count: 40 }, i18n.t, "en")).toBe("40 pages · US\u00a0Letter");
  });

  it("gives centimetres in the language's numbers and US Letter in inches", () => {
    expect(sizeDimensions("a4-portrait", i18n.t, "de")).toBe("21 × 29,7 cm");
    expect(sizeDimensions("letter-landscape", i18n.t, "en")).toBe("11 × 8.5 in");
  });
});
