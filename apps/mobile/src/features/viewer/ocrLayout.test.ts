import { placeOcrBlock, placeOcrBlocks } from "./ocrLayout";

const image = { left: 0, top: 100, width: 400, height: 300 };

describe("placeOcrBlock", () => {
  it("maps a level box onto the rendered image", () => {
    const placed = placeOcrBlock(
      {
        text: "Hello",
        box: [
          [0.25, 0.5],
          [0.75, 0.5],
          [0.75, 0.6],
          [0.25, 0.6],
        ],
      },
      image
    );
    expect(placed?.left).toBeCloseTo(100);
    expect(placed?.top).toBeCloseTo(250);
    expect(placed?.width).toBeCloseTo(200);
    expect(placed?.height).toBeCloseTo(30);
    expect(placed?.angle).toBeCloseTo(0);
  });

  it("turns a tilted box about its centre", () => {
    const placed = placeOcrBlock(
      {
        text: "Tilted",
        box: [
          [0, 0],
          [0.5, 0.5],
          [0.4, 0.6],
          [-0.1, 0.1],
        ],
      },
      { left: 0, top: 0, width: 100, height: 100 }
    );
    expect(placed?.angle).toBeCloseTo(45);
    expect(placed?.width).toBeCloseTo(Math.hypot(50, 50));
    expect((placed?.left ?? 0) + (placed?.width ?? 0) / 2).toBeCloseTo(20);
    expect((placed?.top ?? 0) + (placed?.height ?? 0) / 2).toBeCloseTo(30);
  });

  it("skips blank text and empty boxes", () => {
    const flat: [number, number][] = [
      [0.1, 0.1],
      [0.1, 0.1],
      [0.1, 0.1],
      [0.1, 0.1],
    ];
    expect(placeOcrBlock({ text: "  ", box: flat }, image)).toBeNull();
    expect(placeOcrBlock({ text: "x", box: flat }, image)).toBeNull();
  });

  it("places nothing before the image size is known", () => {
    expect(placeOcrBlocks([{ text: "x", box: [[0, 0], [1, 0], [1, 1], [0, 1]] }], null)).toEqual([]);
  });
});
