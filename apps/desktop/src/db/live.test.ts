import { describe, expect, it, vi } from "vitest";

vi.mock("./database", () => ({ hub: { watch: () => () => undefined } }));

import { remember, spaced, type LiveCache } from "./live";

describe("remember", () => {
  it("keeps only the newest keys when it holds a limit", () => {
    const cache: LiveCache<number> = new Map();
    remember(cache, 2, "a", 1, 1);
    remember(cache, 2, "b", 2, 2);
    remember(cache, 2, "a", 3, 3);
    remember(cache, 2, "c", 4, 4);
    expect([...cache.keys()]).toEqual(["a", "c"]);
    expect(cache.get("a")?.value).toBe(3);
  });

  it("ignores an answer older than the one it holds", () => {
    const cache: LiveCache<string> = new Map();
    remember(cache, 2, "a", "new", 5);
    remember(cache, 2, "a", "old", 4);
    expect(cache.get("a")?.value).toBe("new");
  });
});

describe("spaced", () => {
  it("runs one load at a time, at most once per gap, and once more for changes meanwhile", async () => {
    vi.useFakeTimers();
    try {
      const finish: (() => void)[] = [];
      let runs = 0;
      const gate = spaced(
        () =>
          new Promise<void>(resolve => {
            runs++;
            finish.push(resolve);
          }),
        1000,
      );
      gate.wake();
      gate.wake();
      gate.wake();
      expect(runs).toBe(1);
      finish.shift()?.();
      await vi.advanceTimersByTimeAsync(0);
      expect(runs).toBe(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(runs).toBe(2);
      finish.shift()?.();
      await vi.advanceTimersByTimeAsync(5000);
      expect(runs).toBe(2);
      gate.wake();
      expect(runs).toBe(3);
      finish.shift()?.();
      await vi.advanceTimersByTimeAsync(0);
      gate.wake();
      gate.stop();
      await vi.advanceTimersByTimeAsync(5000);
      expect(runs).toBe(3);
      gate.wake();
      expect(runs).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });
});
