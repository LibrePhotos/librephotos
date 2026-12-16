import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settledLoader } from "./settledLoader";

describe("settledLoader", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("runs one load at a time, once more after changes during it, and delivers the last answer", async () => {
    let version = 0;
    let inFlight = 0;
    let most = 0;
    const answers: number[] = [];
    const release: (() => void)[] = [];
    const loader = settledLoader(
      async () => {
        inFlight += 1;
        most = Math.max(most, inFlight);
        const seen = version;
        await new Promise<void>(r => release.push(r));
        inFlight -= 1;
        return seen;
      },
      { quietMs: 1000, maxWaitMs: 5000 },
      v => answers.push(v),
    );
    loader.now();
    version = 1;
    loader.poke();
    loader.poke();
    await vi.advanceTimersByTimeAsync(1000);
    version = 2;
    loader.now();
    release.shift()?.();
    await vi.advanceTimersByTimeAsync(0);
    release.shift()?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(most).toBe(1);
    expect(release).toHaveLength(0);
    expect(answers).toEqual([2]);
  });

  it("waits for the changes to settle, but not longer than the longest wait", async () => {
    const load = vi.fn(async () => 1);
    const loader = settledLoader(load, { quietMs: 1000, maxWaitMs: 2500 }, () => undefined);
    loader.poke();
    await vi.advanceTimersByTimeAsync(900);
    loader.poke();
    await vi.advanceTimersByTimeAsync(900);
    expect(load).not.toHaveBeenCalled();
    loader.poke();
    await vi.advanceTimersByTimeAsync(699);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(1);
    loader.stop();
    loader.poke();
    await vi.advanceTimersByTimeAsync(5000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
