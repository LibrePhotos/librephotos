export type ShiftDirection = "earlier" | "later";

export type ShiftFields = { direction: ShiftDirection; days: string; hours: string; minutes: string };

export type Shift = { kind: "shift"; seconds: number } | { kind: "none" } | { kind: "invalid" } | { kind: "tooFar" };

export const MAX_SHIFT_SECONDS = 100 * 366 * 24 * 60 * 60;

const UNIT_SECONDS = { days: 86400, hours: 3600, minutes: 60 } as const;

function amount(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return 0;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

export function shiftOf(fields: ShiftFields): Shift {
  let total = 0;
  for (const unit of ["days", "hours", "minutes"] as const) {
    const value = amount(fields[unit]);
    if (value === null) return { kind: "invalid" };
    total += value * UNIT_SECONDS[unit];
  }
  if (total === 0) return { kind: "none" };
  if (total > MAX_SHIFT_SECONDS) return { kind: "tooFar" };
  return { kind: "shift", seconds: fields.direction === "earlier" ? -total : total };
}
