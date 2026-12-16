import type { TFunction } from "i18next";

export type Age = { years: number; months: number; days: number };

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

type Day = { year: number; month: number; day: number };

export function parseBirthDate(value: string): Day | null {
  const match = DAY_KEY.exec(value);
  if (!match) return null;
  const day = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const date = new Date(Date.UTC(day.year, day.month - 1, day.day));
  return date.getUTCMonth() === day.month - 1 && date.getUTCDate() === day.day ? day : null;
}

export function dayOf(date: Date): Day {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

export function dayKey(date: Date): string {
  const { year, month, day } = dayOf(date);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function dayNumber({ year, month, day }: Day): number {
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

export function ageAt(birthDate: string, at: Day): Age | null {
  const born = parseBirthDate(birthDate);
  if (!born) return null;
  const days = dayNumber(at) - dayNumber(born);
  if (days < 0) return null;
  const months = (at.year - born.year) * 12 + at.month - born.month - (at.day < born.day ? 1 : 0);
  return { years: Math.floor(months / 12), months, days };
}

export function ageToday(t: TFunction, age: Age): string {
  if (age.years > 0) return t("person.age.years", { count: age.years });
  if (age.months > 0) return t("person.age.months", { count: age.months });
  if (age.days > 0) return t("person.age.days", { count: age.days });
  return t("person.age.newborn");
}
