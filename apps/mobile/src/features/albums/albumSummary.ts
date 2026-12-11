import { intlLocale } from "@/lib/format";

export function monthSpan(timestamps: readonly (number | null)[], locale?: string): string {
  const known = timestamps.filter((ts): ts is number => ts !== null && Number.isFinite(ts));
  if (known.length === 0) return "";
  const format = (ms: number) => new Date(ms).toLocaleDateString(intlLocale(locale), { month: "short", year: "numeric" });
  const first = format(Math.min(...known));
  const last = format(Math.max(...known));
  return first === last ? first : `${first} – ${last}`;
}

export function joinSummary(parts: readonly (string | null | undefined)[]): string {
  return parts.filter((part): part is string => Boolean(part)).join(" · ");
}
