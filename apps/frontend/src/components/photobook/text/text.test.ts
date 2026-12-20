import { describe, expect, it } from "vitest";
import { captionFor, captionYears } from "./caption";
import { cssFont } from "./fonts";
import { layoutText } from "./layout";

const item = {
  text: "Summer in Norway",
  font: "serif" as const,
  size: 72,
  align: "center" as const,
  bold: true,
  italic: false,
  w: 80,
};

const monospace = (text: string, _look: unknown, px: number) => text.length * px * 0.5;

describe("layoutText", () => {
  it("wraps inside the width in millimetres and aligns each line", () => {
    const layout = layoutText(item, monospace);
    expect(layout.fontSize).toBeCloseTo(25.4);
    expect(layout.lines.map(line => line.text)).toEqual(["Summer", "in", "Norway"]);
    const first = layout.lines[0];
    expect(first?.width).toBeCloseTo(6 * 25.4 * 0.5);
    expect(first?.x).toBeCloseTo((80 - 6 * 12.7) / 2);
    expect(layout.height).toBeCloseTo(3 * 25.4 * 1.3);
    expect(layoutText({ ...item, align: "right" }, monospace).lines[1]?.x).toBeCloseTo(80 - 2 * 12.7);
  });

  it("keeps line breaks, splits long words and finds the direction", () => {
    const layout = layoutText(
      { ...item, size: 10, text: "a\n\nbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" },
      monospace
    );
    expect(layout.lines[0]?.text).toBe("a");
    expect(layout.lines[1]?.text).toBe("");
    expect(layout.lines.length).toBeGreaterThan(3);
    expect(layoutText({ ...item, text: "שלום עולם" }, monospace).direction).toBe("rtl");
    expect(layoutText({ ...item, text: "" }, monospace).height).toBeGreaterThan(0);
  });
});

describe("fonts and captions", () => {
  it("builds a canvas font", () => {
    expect(cssFont({ font: "hand", bold: false, italic: true }, 12)).toBe('italic 400 12.000px "Caveat", cursive');
  });

  it("joins the parts of a caption that exist", () => {
    const photo = { taken_at: "2024-07-01T10:00:00Z", place: "Bergen", caption: null };
    expect(captionFor(photo, ["place", "caption"])).toBe("Bergen");
    expect(captionFor(photo, ["date", "place"])).toMatch(/2024 · Bergen$/);
    expect(captionYears(["2021-01-01T00:00:00Z", null, "2023-05-01T00:00:00Z"])).toBe("2021 – 2023");
    expect(captionYears([null])).toBe("");
  });
});
