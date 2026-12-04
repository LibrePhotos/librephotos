import type { AppDatabase } from "@librephotos/local-db";
import { nextJobDueAt } from "./jobs/queue";

export type WakeClock<H> = {
  now(): number;
  setTimeout(fire: () => void, ms: number): H;
  clearTimeout(handle: H): void;
};

export type DrainWake = {
  arm(db: AppDatabase, opts?: { overdue?: boolean }): Promise<number | null>;
  cancel(): void;
};

export const OVERDUE_WAKE_MS = 1_000;

const systemClock: WakeClock<ReturnType<typeof setTimeout>> = {
  now: () => Date.now(),
  setTimeout: (fire, ms) => setTimeout(fire, ms),
  clearTimeout: (handle) => clearTimeout(handle),
};

export function createDrainWake(start: (db: AppDatabase) => void): DrainWake;
export function createDrainWake<H>(start: (db: AppDatabase) => void, clock: WakeClock<H>): DrainWake;
export function createDrainWake<H>(
  start: (db: AppDatabase) => void,
  clock?: WakeClock<H>
): DrainWake {
  return clock ? wakeWith(start, clock) : wakeWith(start, systemClock);
}

function wakeWith<H>(start: (db: AppDatabase) => void, clock: WakeClock<H>): DrainWake {
  let armed: { handle: H; at: number } | null = null;
  const cancel = (): void => {
    if (armed) clock.clearTimeout(armed.handle);
    armed = null;
  };
  return {
    async arm(db, { overdue = false } = {}) {
      const due = await nextJobDueAt(db);
      const now = clock.now();
      const at = due !== null && due <= now && overdue ? now + OVERDUE_WAKE_MS : due;
      if (at == null || at <= now) {
        cancel();
        return null;
      }
      if (armed?.at === at) return at;
      cancel();
      const handle = clock.setTimeout(() => {
        armed = null;
        start(db);
      }, at - now);
      armed = { handle, at };
      return at;
    },
    cancel,
  };
}
