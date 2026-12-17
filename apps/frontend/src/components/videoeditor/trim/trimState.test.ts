import { describe, expect, it } from "vitest";
import { formatPosition } from "../timeline/format";
import {
  clampRange,
  cutsExactly,
  cutStart,
  isWhole,
  keptLength,
  trimHistory,
  trimReducer,
  wholeVideo,
} from "./trimState";
import { formatKeep, parseTimecode, rulerText } from "./trimTime";

describe("trim range", () => {
  it("keeps a handle inside the video and 0.1 s from the other one", () => {
    expect(clampRange({ start: -3, end: 10, exact: false }, 20, "start").start).toBe(0);
    expect(clampRange({ start: 9.99, end: 10, exact: false }, 20, "start").start).toBe(9.9);
    expect(clampRange({ start: 2, end: 30, exact: false }, 20, "end").end).toBe(20);
    expect(clampRange({ start: 2, end: 2, exact: false }, 20, "end").end).toBe(2.1);
  });

  it("knows the whole video", () => {
    expect(isWhole(wholeVideo(12.5), 12.5)).toBe(true);
    expect(isWhole({ start: 0.5, end: 12.5, exact: false }, 12.5)).toBe(false);
  });
});

describe("what a save keeps", () => {
  it("starts a fast cut at the keyframe before In and an exact one at In", () => {
    const fast = { start: 4.8, end: 10.6, exact: false };
    expect(cutStart(fast, 3.04, 15)).toBe(3.04);
    expect(keptLength(fast, 3.04, 15)).toBeCloseTo(7.56);
    expect(keptLength({ ...fast, exact: true }, 3.04, 15)).toBeCloseTo(5.8);
    expect(keptLength(fast, null, 15)).toBeCloseTo(5.8);
  });

  it("encodes a fast cut again when its keyframe would keep the whole video", () => {
    const tail = { start: 0.5, end: 15, exact: false };
    expect(cutsExactly(tail, 0, 15)).toBe(true);
    expect(keptLength(tail, 0, 15)).toBeCloseTo(14.5);
    expect(cutsExactly({ ...tail, end: 12 }, 0, 15)).toBe(false);
    expect(keptLength({ ...tail, end: 12 }, 0, 15)).toBeCloseTo(12);
  });
});

describe("trim history", () => {
  it("undoes and redoes a step and drops the redo on a new one", () => {
    const first = { start: 1, end: 5, exact: false };
    const second = { start: 2, end: 5, exact: false };
    let history = trimReducer(trimHistory(wholeVideo(10)), { type: "set", range: first });
    history = trimReducer(history, { type: "set", range: second });
    history = trimReducer(history, { type: "undo" });
    expect(history.present).toEqual(first);
    history = trimReducer(history, { type: "redo" });
    expect(history.present).toEqual(second);
    history = trimReducer(history, { type: "undo" });
    history = trimReducer(history, { type: "set", range: { ...first, exact: true } });
    expect(history.future).toEqual([]);
  });

  it("takes no step for the same range", () => {
    const history = trimHistory(wholeVideo(10));
    expect(trimReducer(history, { type: "set", range: wholeVideo(10) })).toBe(history);
  });
});

describe("timecodes", () => {
  it("writes and reads minutes, seconds and hundredths", () => {
    expect(formatPosition(68)).toBe("1:08.00");
    expect(formatPosition(21.844)).toBe("0:21.84");
    expect(parseTimecode("1:08.5")).toBe(68.5);
    expect(parseTimecode("12.25")).toBe(12.25);
    expect(parseTimecode("1:x")).toBeNull();
  });
});

describe("lengths", () => {
  it("writes the kept length in tenths", () => {
    expect(formatKeep(7.56)).toBe("0:07.6");
    expect(formatKeep(65.04)).toBe("1:05.0");
  });

  it("labels half-second ruler steps apart", () => {
    expect([0, 0.5, 1, 1.5].map(time => rulerText(time, 0.5))).toEqual(["0:00.0", "0:00.5", "0:01.0", "0:01.5"]);
    expect(rulerText(60, 10)).toBe("1:00");
  });
});
