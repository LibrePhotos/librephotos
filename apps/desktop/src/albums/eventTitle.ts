import type { LocalEventTimeOfDay, LocalEventTitleParts } from "@librephotos/local-db";
import { formatLocale, t } from "../i18n";

const MULTI_DAY_SPAN = 3;
const MONDAY = Date.UTC(2024, 0, 1);
const DAY_MS = 86_400_000;
const DAY: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeZone: "UTC" };

function weekdayName(weekday: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(MONDAY + (weekday - 1) * DAY_MS);
}

function joinList(items: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
}

function weekdayWithTime(weekday: string, timeOfDay: LocalEventTimeOfDay | null): string {
  switch (timeOfDay) {
    case "early_morning":
      return t("autoalbum.title.earlyMorning", { weekday });
    case "morning":
      return t("autoalbum.title.morning", { weekday });
    case "afternoon":
      return t("autoalbum.title.afternoon", { weekday });
    case "evening":
      return t("autoalbum.title.evening", { weekday });
    case null:
      return weekday;
  }
}

function describeWhen(parts: LocalEventTitleParts, locale: string): string | undefined {
  if (parts.weekend) return t("autoalbum.title.weekend");
  if (parts.span_days >= MULTI_DAY_SPAN) return t("autoalbum.title.days", { count: parts.span_days });
  if (parts.weekday === null) return undefined;
  return weekdayWithTime(weekdayName(parts.weekday, locale), parts.time_of_day);
}

function withCompany(when: string, parts: LocalEventTitleParts, locale: string): string {
  const people = joinList(parts.people, locale);
  const places = joinList(parts.places, locale);
  if (parts.people.length > 0 && parts.places.length > 0) return t("autoalbum.title.withPeopleInPlaces", { when, people, places });
  if (parts.people.length > 0) return t("autoalbum.title.withPeople", { when, people });
  if (parts.places.length > 0) return t("autoalbum.title.inPlaces", { when, places });
  return when;
}

export function formatEventTitle(parts: LocalEventTitleParts, locale: string = formatLocale()): string {
  const when = describeWhen(parts, locale);
  return when === undefined ? t("autoalbum.title.fallback", { date: parts.date }) : withCompany(when, parts, locale);
}

export function formatEventDaySpan(startMs: number, endMs: number, locale: string = formatLocale()): string {
  const format = new Intl.DateTimeFormat(locale, DAY);
  if (Math.floor(startMs / DAY_MS) === Math.floor(endMs / DAY_MS)) return format.format(startMs);
  return format.formatRange(startMs, endMs);
}
