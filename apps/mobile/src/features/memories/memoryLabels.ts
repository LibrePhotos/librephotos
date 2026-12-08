import { MemoryType, type Memory } from "@librephotos/api-client";
import { intlLocale } from "@/lib/format";

type DatedMemory = Readonly<Pick<Memory, "type" | "date">>;

function calendarDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(day.getTime()) ? null : day;
}

export function memoryMonthLabel(memory: DatedMemory, locale?: string): string | null {
  if (memory.type !== MemoryType.MONTH_YEARS_AGO) return null;
  const day = calendarDay(memory.date);
  return day ? day.toLocaleDateString(intlLocale(locale), { month: "long", year: "numeric" }) : null;
}

export function memoryDayLabel(memory: DatedMemory, locale?: string): string | null {
  if (memory.type !== MemoryType.YEARS_AGO) return null;
  const day = calendarDay(memory.date);
  return day ? day.toLocaleDateString(intlLocale(locale), { month: "short", day: "numeric" }) : null;
}

export type MemoryText = Readonly<{ title: string; details: string }>;

export function memoryText(
  memory: Readonly<Pick<Memory, "type" | "date" | "years_ago" | "location">>,
  yearsAgo: (count: number) => string,
  locale?: string
): MemoryText {
  const title = memoryMonthLabel(memory, locale) ?? yearsAgo(memory.years_ago);
  const details = [memory.location || null, memoryDayLabel(memory, locale)].filter(Boolean).join(" · ");
  return { title, details };
}
