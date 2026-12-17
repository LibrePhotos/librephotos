import { describe, expect, it } from "vitest";
import { clampRange, isWhole, trimHistory, trimReducer, wholeVideo } from "./trimState";
import { formatTimecode, parseTimecode } from "./trimTime";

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
    expect(formatTimecode(68)).toBe("1:08.00");
    expect(formatTimecode(21.844)).toBe("0:21.84");
    expect(parseTimecode("1:08.5")).toBe(68.5);
    expect(parseTimecode("12.25")).toBe(12.25);
    expect(parseTimecode("1:x")).toBeNull();
  });
});
