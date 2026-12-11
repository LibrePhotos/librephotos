export type ShiftUnit = "days" | "hours" | "minutes" | "seconds";
export type ShiftDirection = "earlier" | "later";
export type ShiftAmount = Record<ShiftUnit, number> & { direction: ShiftDirection };

export const SHIFT_UNITS: readonly ShiftUnit[] = ["days", "hours", "minutes", "seconds"];
export const UNIT_MAX: Record<ShiftUnit, number> = { days: 36500, hours: 23, minutes: 59, seconds: 59 };
const UNIT_SECONDS: Record<ShiftUnit, number> = { days: 86400, hours: 3600, minutes: 60, seconds: 1 };
const UNIT_NAME: Record<ShiftUnit, [string, string]> = {
  days: ["day", "days"],
  hours: ["hour", "hours"],
  minutes: ["minute", "minutes"],
  seconds: ["second", "seconds"],
};

export const NO_SHIFT: ShiftAmount = { direction: "earlier", days: 0, hours: 0, minutes: 0, seconds: 0 };

export function shiftSeconds(a: ShiftAmount): number {
  let total = 0;
  for (const unit of SHIFT_UNITS) total += Math.max(0, Math.trunc(a[unit])) * UNIT_SECONDS[unit];
  return a.direction === "earlier" ? -total : total;
}

export function describeDuration(seconds: number): string {
  let left = Math.abs(Math.trunc(seconds));
  const parts: string[] = [];
  for (const unit of SHIFT_UNITS) {
    const n = Math.floor(left / UNIT_SECONDS[unit]);
    left -= n * UNIT_SECONDS[unit];
    const [one, many] = UNIT_NAME[unit];
    if (n > 0) parts.push(`${n.toLocaleString()} ${n === 1 ? one : many}`);
  }
  return parts.join(", ");
}

const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/;

export function wallClockMs(takenAt: string): number | null {
  const m = WALL_CLOCK.exec(takenAt);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const date = new Date(0);
  date.setUTCFullYear(Number(y), Number(mo) - 1, Number(d));
  date.setUTCHours(Number(h), Number(mi), Number(s ?? "0"), 0);
  const ms = date.getTime();
  return Number.isFinite(ms) ? ms : null;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

export function wallClockIso(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export function shiftTakenAt(takenAt: string, seconds: number): string | null {
  const ms = wallClockMs(takenAt);
  if (ms === null) return null;
  const shifted = ms + seconds * 1000;
  const year = new Date(shifted).getUTCFullYear();
  return year < 1 || year > 9999 ? null : wallClockIso(shifted);
}

export function setTakenAt(day: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}(:\d{2})?$/.test(time)) return null;
  const iso = `${day}T${time.length === 5 ? `${time}:00` : time}`;
  const ms = wallClockMs(iso);
  return ms !== null && wallClockIso(ms) === iso ? iso : null;
}
