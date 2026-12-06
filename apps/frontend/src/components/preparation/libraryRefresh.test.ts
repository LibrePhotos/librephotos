import type { LibraryPreparation } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { firstMark, nextRefresh } from "./libraryRefresh";

type Scan = LibraryPreparation["scan"];

const idle = (finished: string | null): Scan => ({
  state: "idle",
  current: 0,
  target: 0,
  last_finished_job: finished,
});
const running = (current: number, finished: string | null = null): Scan => ({
  state: "running",
  current,
  target: 200_000,
  last_finished_job: finished,
});

function refreshesOf(scans: Scan[], libraryEmpty: boolean): number[] {
  let mark = firstMark(scans[0] ?? idle(null), libraryEmpty);
  return scans.flatMap((scan, index) => {
    const next = nextRefresh(mark, scan);
    mark = next.mark;
    return next.refresh ? [index] : [];
  });
}

describe("when the photo lists are read again", () => {
  it("is with the first photo, as they grow, and once at the end", () => {
    const scans = [running(0), running(1), running(2), running(21), running(22), running(60), idle("a"), idle("a")];
    expect(refreshesOf(scans, true)).toEqual([1, 3, 5, 6]);
  });

  it("stays rare in a library of 200,000 photos", () => {
    const polls = Array.from({ length: 20_000 }, (_, index) => running(index * 10));
    expect(refreshesOf([...polls, idle("a")], true).length).toBeLessThan(30);
  });

  it("is also after a scan nobody saw running", () => {
    expect(refreshesOf([idle("a"), idle("b")], false)).toEqual([1]);
  });

  it("is once for an empty library whose scan ended before the page asked", () => {
    expect(refreshesOf([idle("a"), idle("a")], true)).toEqual([0]);
  });

  it("is never while nothing changes", () => {
    expect(refreshesOf([idle("a"), idle("a")], false)).toEqual([]);
    expect(refreshesOf([idle(null), idle(null)], true)).toEqual([]);
  });

  it("starts over with the next scan", () => {
    const scans = [running(500, "a"), idle("b"), running(1, "b"), idle("c")];
    expect(refreshesOf(scans, false)).toEqual([1, 2, 3]);
  });
});
