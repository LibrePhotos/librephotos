import { describe, expect, it } from "vitest";
import { drawTitle, frameOf, type TitleCanvas } from "./drawTitle";
import { breakTokens, directionOf, layoutTitle, titleAtPoint, wrapLines } from "./layout";

const charWidth = (text: string) => Array.from(text).length * 10;

describe("wrapping", () => {
  it("breaks Latin text between words", () => {
    expect(wrapLines("one two three four", 100, charWidth)).toEqual(["one two", "three four"]);
  });

  it("breaks CJK text between characters", () => {
    expect(breakTokens("夏の思い出")).toEqual(["夏", "の", "思", "い", "出"]);
    expect(wrapLines("夏の思い出です", 30, charWidth)).toEqual(["夏の思", "い出で", "す"]);
  });

  it("breaks a word longer than the line and keeps line breaks", () => {
    expect(wrapLines("abcdefghij", 40, charWidth)).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapLines("a\nb", 100, charWidth)).toEqual(["a", "b"]);
  });
});

describe("layout", () => {
  const measure = (text: string, size: number) => Array.from(text).length * size * 0.5;

  it("scales the font to the short side of the frame and places the block", () => {
    const wide = layoutTitle(
      { text: "Summer", size: "large", position: "top" },
      { width: 1920, height: 1080 },
      measure
    );
    const tall = layoutTitle(
      { text: "Summer", size: "large", position: "top" },
      { width: 1080, height: 1920 },
      measure
    );
    expect(wide.fontSize).toBeCloseTo(108);
    expect(tall.fontSize).toBeCloseTo(108);
    const center = layoutTitle({ text: "x", size: "small", position: "center" }, { width: 100, height: 100 }, measure);
    const bottom = layoutTitle({ text: "x", size: "small", position: "bottom" }, { width: 100, height: 100 }, measure);
    expect(center.firstBaseline).toBeLessThan(bottom.firstBaseline);
    expect(wide.firstBaseline).toBeLessThan(center.firstBaseline * 10.8);
  });

  it("shrinks a long text until it fits the frame height", () => {
    const layout = layoutTitle(
      { text: "word ".repeat(40), size: "large", position: "center" },
      { width: 400, height: 225 },
      measure
    );
    expect(layout.lines.length * layout.lineHeight).toBeLessThanOrEqual(225 * 0.8);
  });

  it("writes Arabic and Hebrew right to left", () => {
    expect(directionOf("مرحبا")).toBe("rtl");
    expect(directionOf("«שלום»")).toBe("rtl");
    expect(directionOf("Hello مرحبا")).toBe("ltr");
  });
});

describe("drawing", () => {
  it("outlines then fills each line on any frame size", () => {
    const calls: string[] = [];
    const context: TitleCanvas = {
      font: "",
      textAlign: "start",
      textBaseline: "alphabetic",
      direction: "inherit",
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      lineJoin: "miter",
      shadowColor: "",
      shadowBlur: 0,
      measureText: text => ({ ...new TextMetricsLike(), width: text.length * 8 }),
      fillText: text => calls.push(`fill ${text}`),
      strokeText: text => calls.push(`stroke ${text}`),
      save: () => calls.push("save"),
      restore: () => calls.push("restore"),
    };
    drawTitle(context, { text: "שלום", size: "medium", position: "bottom" }, frameOf({ aspect: "9:16" }), "Inter");
    expect(calls).toEqual(["save", "stroke שלום", "fill שלום", "restore"]);
    expect(context.direction).toBe("rtl");
    expect(context.textAlign).toBe("center");
  });
});

class TextMetricsLike implements TextMetrics {
  actualBoundingBoxAscent = 0;
  actualBoundingBoxDescent = 0;
  actualBoundingBoxLeft = 0;
  actualBoundingBoxRight = 0;
  alphabeticBaseline = 0;
  emHeightAscent = 0;
  emHeightDescent = 0;
  fontBoundingBoxAscent = 0;
  fontBoundingBoxDescent = 0;
  hangingBaseline = 0;
  ideographicBaseline = 0;
  width = 0;
}

describe("title at a point", () => {
  const measure = (text: string, size: number) => Array.from(text).length * size * 0.5;
  const frame = { width: 1920, height: 1080 };
  const top = { id: "a", text: "Top", size: "medium" as const, position: "top" as const };
  const middle = { id: "b", text: "Middle", size: "medium" as const, position: "center" as const };

  it("finds the title drawn where the pointer is", () => {
    expect(titleAtPoint([top, middle], frame, measure, 960, 540)?.id).toBe("b");
    expect(titleAtPoint([top, middle], frame, measure, 960, 120)?.id).toBe("a");
    expect(titleAtPoint([top, middle], frame, measure, 960, 1000)).toBeUndefined();
  });

  it("prefers the title drawn last where two cover the point", () => {
    const other = { ...middle, id: "c" };
    expect(titleAtPoint([middle, other], frame, measure, 960, 540)?.id).toBe("c");
  });
});
