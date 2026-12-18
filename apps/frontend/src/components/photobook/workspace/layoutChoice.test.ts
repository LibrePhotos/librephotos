import { describe, expect, it } from "vitest";
import { bookLayoutFor, phoneLandscapeFor } from "./layoutChoice";

describe("editor layout choice", () => {
  it("keeps the desktop layout in a short desktop window", () => {
    expect(bookLayoutFor({ width: 1366, height: 598, coarse: false })).toBe("desktop");
    expect(bookLayoutFor({ width: 1280, height: 720, coarse: false })).toBe("desktop");
  });

  it("takes the phone layout for narrow screens and short touch screens", () => {
    expect(bookLayoutFor({ width: 390, height: 844, coarse: true })).toBe("phone");
    expect(bookLayoutFor({ width: 844, height: 390, coarse: true })).toBe("phone");
    expect(bookLayoutFor({ width: 899, height: 900, coarse: false })).toBe("phone");
    expect(bookLayoutFor({ width: 932, height: 430, coarse: true })).toBe("phone");
    expect(bookLayoutFor({ width: 1024, height: 768, coarse: true })).toBe("desktop");
  });

  it("lays a phone on its side out in a row", () => {
    expect(phoneLandscapeFor({ width: 844, height: 390, coarse: true })).toBe(true);
    expect(phoneLandscapeFor({ width: 390, height: 844, coarse: true })).toBe(false);
  });
});
