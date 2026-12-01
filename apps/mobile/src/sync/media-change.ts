export const MEDIA_CHANGE_DEBOUNCE_MS = 5_000;
export const MEDIA_CHANGE_MIN_RUN_GAP_MS = 60_000;
export const MEDIA_CHANGE_MIN_DIFF_GAP_MS = 10 * 60_000;

export type MediaChangeClock<H> = {
  now(): number;
  setTimeout(fire: () => void, ms: number): H;
  clearTimeout(handle: H): void;
};

export type MediaChangeActions = {
  requestDiff(): void;
  runScan(): void;
};

export type MediaChangeGate = {
  onChange(): void;
  cancel(): void;
};

export function createMediaChangeGate<H>(actions: MediaChangeActions, clock: MediaChangeClock<H>): MediaChangeGate {
  let timer: H | null = null;
  let lastRun = Number.NEGATIVE_INFINITY;
  let lastDiff = Number.NEGATIVE_INFINITY;

  const fire = (): void => {
    timer = null;
    const now = clock.now();
    lastRun = now;
    if (now - lastDiff >= MEDIA_CHANGE_MIN_DIFF_GAP_MS) {
      lastDiff = now;
      actions.requestDiff();
    }
    actions.runScan();
  };

  return {
    onChange() {
      if (timer != null) return;
      const now = clock.now();
      const wait = Math.max(MEDIA_CHANGE_DEBOUNCE_MS, lastRun + MEDIA_CHANGE_MIN_RUN_GAP_MS - now);
      timer = clock.setTimeout(fire, wait);
    },
    cancel() {
      if (timer != null) clock.clearTimeout(timer);
      timer = null;
    },
  };
}
