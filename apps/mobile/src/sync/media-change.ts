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
  let scanTimer: H | null = null;
  let diffTimer: H | null = null;
  let lastRun = Number.NEGATIVE_INFINITY;
  let lastDiff = Number.NEGATIVE_INFINITY;

  const runScan = (): void => {
    lastRun = clock.now();
    actions.runScan();
  };

  const runDiff = (): void => {
    diffTimer = null;
    lastDiff = clock.now();
    actions.requestDiff();
    if (scanTimer == null) runScan();
  };

  const fireScan = (): void => {
    scanTimer = null;
    const now = clock.now();
    if (now - lastDiff >= MEDIA_CHANGE_MIN_DIFF_GAP_MS) {
      if (diffTimer != null) clock.clearTimeout(diffTimer);
      diffTimer = null;
      lastDiff = now;
      actions.requestDiff();
    } else {
      diffTimer ??= clock.setTimeout(runDiff, lastDiff + MEDIA_CHANGE_MIN_DIFF_GAP_MS - now);
    }
    runScan();
  };

  return {
    onChange() {
      if (scanTimer != null) return;
      const now = clock.now();
      const wait = Math.max(MEDIA_CHANGE_DEBOUNCE_MS, lastRun + MEDIA_CHANGE_MIN_RUN_GAP_MS - now);
      scanTimer = clock.setTimeout(fireScan, wait);
    },
    cancel() {
      if (scanTimer != null) clock.clearTimeout(scanTimer);
      if (diffTimer != null) clock.clearTimeout(diffTimer);
      scanTimer = null;
      diffTimer = null;
    },
  };
}
