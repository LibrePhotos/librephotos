import { describe, expect, it } from "vitest";
import { cardWindow } from "./cardWindow";

const base = { width: 1000, minWidth: 160, gap: 16, ratio: 1, viewport: 600, overscan: 1 };

describe("the window of a card grid", () => {
  it("fits as many columns as the narrowest card allows and squares the rows", () => {
    const w = cardWindow({ ...base, count: 10, top: 0 });
    expect(w.columns).toBe(5);
    expect(w.rowHeight).toBeCloseTo(187.2);
    expect(w.height).toBeCloseTo(2 * 203.2 - 16);
    expect([w.first, w.end, w.offset]).toEqual([0, 10, 0]);
  });

  it("renders only the rows on screen and one either side of thousands of cards", () => {
    const w = cardWindow({ ...base, count: 5000, top: 20_000 });
    const stride = 203.2;
    const firstRow = Math.floor(20_000 / stride) - 1;
    expect(w.first).toBe(firstRow * 5);
    expect(w.offset).toBeCloseTo(firstRow * stride);
    expect(w.end - w.first).toBeLessThanOrEqual(5 * 6);
    expect(w.height).toBeCloseTo(1000 * stride - 16);
  });

  it("makes portrait rows taller", () => {
    expect(cardWindow({ ...base, count: 3, top: 0, minWidth: 120, ratio: 4 / 3 }).rowHeight).toBeGreaterThan(
      cardWindow({ ...base, count: 3, top: 0, minWidth: 120 }).rowHeight,
    );
  });

  it("stops at the last card when scrolled past the end", () => {
    const w = cardWindow({ ...base, count: 12, top: 50_000 });
    expect(w.end).toBe(12);
    expect(w.first).toBeLessThanOrEqual(w.end);
  });

  it("keeps one column before the first measurement", () => {
    const w = cardWindow({ ...base, count: 400, top: 0, width: 0, viewport: 0 });
    expect(w.columns).toBe(1);
    expect(w.end).toBeLessThanOrEqual(400);
  });
});
