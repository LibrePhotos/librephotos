export type SettledLoader = { poke(): void; now(): void; stop(): void };

export function settledLoader<T>(
  load: () => Promise<T>,
  timing: { quietMs: number; maxWaitMs: number },
  deliver: (value: T) => void,
  fail: (error: unknown) => void = () => undefined,
): SettledLoader {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let firstPoke: number | null = null;
  let running = false;
  let again = false;
  let stopped = false;
  const run = () => {
    if (stopped) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    void (async () => {
      do {
        again = false;
        try {
          const value = await load();
          if (!stopped && !again) deliver(value);
        } catch (e) {
          fail(e);
        }
      } while (again && !stopped);
      running = false;
    })();
  };
  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    firstPoke = null;
  };
  return {
    poke() {
      if (stopped) return;
      const now = Date.now();
      firstPoke ??= now;
      if (timer !== null) clearTimeout(timer);
      const wait = Math.min(timing.quietMs, Math.max(0, firstPoke + timing.maxWaitMs - now));
      timer = setTimeout(() => {
        cancel();
        run();
      }, wait);
    },
    now() {
      cancel();
      run();
    },
    stop() {
      stopped = true;
      cancel();
    },
  };
}
