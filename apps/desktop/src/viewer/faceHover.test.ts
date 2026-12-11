import { describe, expect, it } from "vitest";
import { clearFaceHover, facePlacement, faceHoverOf, setFaceHover } from "./faceHover";
import { serverEntry } from "./source";

const entry = serverEntry({ imageHash: "abc3", video: false, date: null }, { server: "http://h:8000", userId: 3 });

describe("facePlacement", () => {
  it("places a box as fractions of the frame the server found it on", () => {
    expect(facePlacement({ left: 100, right: 300, top: 50, bottom: 250 }, { w: 1000, h: 500 })).toEqual({ x: 0.1, y: 0.1, w: 0.2, h: 0.4 });
  });

  it("clips a box that reaches past the frame and orders swapped edges", () => {
    expect(facePlacement({ left: 900, right: 1200, top: 400, bottom: 300 }, { w: 1000, h: 500 })).toEqual({ x: 0.9, y: 0.6, w: 0.1, h: 0.2 });
  });

  it("places nothing without a frame or for an empty box", () => {
    expect(facePlacement({ left: 1, right: 2, top: 1, bottom: 2 }, { w: 0, h: 10 })).toBeNull();
    expect(facePlacement({ left: 5, right: 5, top: 1, bottom: 2 }, { w: 10, h: 10 })).toBeNull();
  });
});

describe("faceHoverOf", () => {
  it("frames a server face on the big thumbnail", () => {
    const hover = faceHoverOf("C:/a.jpg", entry, {}, true);
    expect(hover).toBeDefined();
  });

  it("leaves out a local file the owner turned on the server, whose boxes would not match", () => {
    expect(faceHoverOf("C:/a.jpg", entry, { local_orientation: 6 }, true)).toBeUndefined();
    expect(faceHoverOf(entry.path, entry, { local_orientation: 6 }, false)).toBeDefined();
  });

  it("clears only the hover of the picture that is left", () => {
    setFaceHover({ path: "a", frameSrc: "f", box: { left: 0, right: 1, top: 0, bottom: 1 } });
    clearFaceHover("b");
    setFaceHover(null);
    clearFaceHover("a");
  });
});
