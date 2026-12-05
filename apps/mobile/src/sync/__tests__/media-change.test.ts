import {
  createMediaChangeGate,
  MEDIA_CHANGE_DEBOUNCE_MS,
  MEDIA_CHANGE_MIN_DIFF_GAP_MS,
  MEDIA_CHANGE_MIN_RUN_GAP_MS,
  type MediaChangeClock,
} from "../media-change";

class Clock implements MediaChangeClock<number> {
  at = 0;
  next = 1;
  timers = new Map<number, { due: number; fire: () => void }>();
  now() {
    return this.at;
  }
  setTimeout(fire: () => void, ms: number) {
    const handle = this.next;
    this.next += 1;
    this.timers.set(handle, { due: this.at + ms, fire });
    return handle;
  }
  clearTimeout(handle: number) {
    this.timers.delete(handle);
  }
  advance(ms: number) {
    const end = this.at + ms;
    for (;;) {
      const due = [...this.timers.entries()].filter(([, t]) => t.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
      if (!due) break;
      this.timers.delete(due[0]);
      this.at = due[1].due;
      due[1].fire();
    }
    this.at = end;
  }
}

describe("media-library change events", () => {
  it("turns a storm of change events into one scan a minute and one diff request every ten minutes", () => {
    const clock = new Clock();
    let scans = 0;
    let diffs = 0;
    const gate = createMediaChangeGate(
      {
        runScan: () => {
          scans += 1;
        },
        requestDiff: () => {
          diffs += 1;
        },
      },
      clock
    );

    for (let second = 0; second < 20 * 60; second += 1) {
      gate.onChange();
      clock.advance(1_000);
    }

    expect(scans).toBeLessThanOrEqual(21);
    expect(scans).toBeGreaterThanOrEqual(19);
    expect(diffs).toBe(2);
  });

  it("scans once, a few seconds after a single change", () => {
    const clock = new Clock();
    const scans: number[] = [];
    const gate = createMediaChangeGate({ runScan: () => scans.push(clock.now()), requestDiff: () => undefined }, clock);

    gate.onChange();
    gate.onChange();
    clock.advance(MEDIA_CHANGE_MIN_RUN_GAP_MS * 3);

    expect(scans).toEqual([MEDIA_CHANGE_DEBOUNCE_MS]);
  });

  it("runs a diff ten minutes after the last one for a change inside the window, instead of dropping it", () => {
    const clock = new Clock();
    const log: string[] = [];
    const gate = createMediaChangeGate(
      {
        runScan: () => log.push(`scan@${clock.now()}`),
        requestDiff: () => log.push(`diff@${clock.now()}`),
      },
      clock
    );

    gate.onChange();
    clock.advance(120_000);
    gate.onChange();
    clock.advance(48 * 3600_000);

    expect(log).toEqual([
      "diff@5000",
      "scan@5000",
      "scan@125000",
      `diff@${5_000 + MEDIA_CHANGE_MIN_DIFF_GAP_MS}`,
      `scan@${5_000 + MEDIA_CHANGE_MIN_DIFF_GAP_MS}`,
    ]);
  });
});
