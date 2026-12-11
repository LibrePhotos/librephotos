import { describe, expect, it } from "vitest";
import { tick, upcoming, VIDEO_MAX_MS, VIDEO_WATCH_START, watchVideo } from "./slideshowClock";

describe("upcoming", () => {
  it("goes on after the shown item and wraps around to the first", () => {
    expect(upcoming(4, 2)).toEqual([3, 0, 1]);
    expect(upcoming(4, 3)).toEqual([0, 1, 2]);
  });

  it("has nothing to go to with one item", () => {
    expect(upcoming(1, 0)).toEqual([]);
    expect(upcoming(0, 0)).toEqual([]);
  });
});

describe("tick", () => {
  it("fills the ring over the chosen seconds and is done at the end", () => {
    expect(tick(0, 50, 5)).toEqual({ elapsedMs: 50, progress: 0.01, done: false });
    expect(tick(2450, 50, 5)).toEqual({ elapsedMs: 2500, progress: 0.5, done: false });
    expect(tick(4950, 50, 5)).toEqual({ elapsedMs: 5000, progress: 1, done: true });
    expect(tick(5000, 50, 5).progress).toBe(1);
  });
});

describe("watchVideo", () => {
  const run = (times: number[], seconds: number) => {
    let watch = VIDEO_WATCH_START;
    const verdicts: string[] = [];
    for (const time of times) {
      const step = watchVideo(watch, time, 1000, seconds);
      watch = step.watch;
      verdicts.push(step.verdict);
    }
    return verdicts;
  };

  it("lets a playing video run", () => {
    expect(run([0.5, 1.5, 2.5, 3.5], 5)).toEqual(["playing", "playing", "playing", "playing"]);
  });

  it("gives up on a video whose time stands still for the longer of the interval and 10 seconds", () => {
    const still = Array.from({ length: 11 }, () => 2);
    expect(run(still, 5).indexOf("stuck")).toBe(10);
    expect(run(Array.from({ length: 16 }, () => 2), 15).indexOf("stuck")).toBe(15);
  });

  it("starts counting again when the time moves", () => {
    const times = [...Array.from({ length: 9 }, () => 2), 3, ...Array.from({ length: 9 }, () => 3)];
    expect(run(times, 5)).not.toContain("stuck");
  });

  it("moves on after five minutes of a long recording", () => {
    const times = Array.from({ length: VIDEO_MAX_MS / 1000 }, (_, i) => i + 1);
    const verdicts = run(times, 5);
    expect(verdicts.indexOf("tooLong")).toBe(VIDEO_MAX_MS / 1000 - 1);
  });
});
