export type ShiftDirection = "earlier" | "later";

export type ShiftFields = { direction: ShiftDirection; days: string; hours: string; minutes: string };

const UNIT_SECONDS = { days: 86400, hours: 3600, minutes: 60 } as const;
const UNIT_MAX = { days: 36500, hours: 876000, minutes: 52560000 } as const;

function amount(text: string, max: number): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return 0;
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= max ? value : null;
}

export function shiftSeconds(fields: ShiftFields): number | null {
  let total = 0;
  for (const unit of ["days", "hours", "minutes"] as const) {
    const value = amount(fields[unit], UNIT_MAX[unit]);
    if (value === null) return null;
    total += value * UNIT_SECONDS[unit];
  }
  if (total === 0) return null;
  return fields.direction === "earlier" ? -total : total;
}
