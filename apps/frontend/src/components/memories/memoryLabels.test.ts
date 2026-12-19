import type { Memory } from "@librephotos/api-client";
import { MemoryType } from "@librephotos/api-client";
import { Settings } from "luxon";
import { afterEach, describe, expect, test } from "vitest";
import i18n from "../../i18n";
import { memoryBirthdayLabels, memoryDayLabel, memoryMonthLabel } from "./memoryLabels";

/**
 * The backend deliberately sends no titles -- it has no translations -- so the
 * card composes them. A day memory is named "N years ago" (by the caller) and
 * shows its day; a month memory is named by its month and shows nothing extra.
 */
const dayMemory = {
  id: "years_ago-2019",
  type: MemoryType.YEARS_AGO,
  years_ago: 7,
  year: 2019,
  date: "2019-08-24",
  start_date: "2019-08-22",
  end_date: "2019-08-24",
  location: "",
  person: null,
  age: null,
  numberOfItems: 3,
} satisfies Omit<Memory, "cover" | "items">;

const monthMemory = { ...dayMemory, type: MemoryType.MONTH_YEARS_AGO, date: "2019-08-03" };

const originalLocale = Settings.defaultLocale;

afterEach(() => {
  Settings.defaultLocale = originalLocale;
});

describe("memoryMonthLabel", () => {
  test("names a month memory by its month", () => {
    Settings.defaultLocale = "en";
    expect(memoryMonthLabel(monthMemory)).toBe("August 2019");
  });

  test("leaves a day memory to the caller", () => {
    expect(memoryMonthLabel(dayMemory)).toBeNull();
  });

  test("follows the interface language", () => {
    Settings.defaultLocale = "de";
    expect(memoryMonthLabel(monthMemory)).toBe("August 2019");
    expect(memoryMonthLabel({ ...monthMemory, date: "2019-05-03" })).toBe("Mai 2019");
  });
});

describe("memoryBirthdayLabels", () => {
  const birthday = { ...dayMemory, type: MemoryType.BIRTHDAY, person: { id: 7, name: "Emma" }, age: 5 };

  test("names the person and gives the age they turned and the year", async () => {
    await i18n.changeLanguage("en");
    expect(memoryBirthdayLabels(i18n.t, birthday)).toEqual({ title: "Emma's birthday", details: "Age 5 · 2019" });
  });

  test("calls the year of the birth newborn", async () => {
    await i18n.changeLanguage("en");
    expect(memoryBirthdayLabels(i18n.t, { ...birthday, age: 0 })?.details).toBe("Newborn · 2019");
  });

  test("leaves other memories to the other labels", () => {
    expect(memoryBirthdayLabels(i18n.t, dayMemory)).toBeNull();
    expect(memoryBirthdayLabels(i18n.t, { ...birthday, person: null })).toBeNull();
  });
});

describe("memoryDayLabel", () => {
  test("gives the day of a day memory, without the year its title already says", () => {
    Settings.defaultLocale = "en";
    expect(memoryDayLabel(dayMemory)).toBe("Aug 24");
  });

  test("says nothing for a month memory, which is already named by its month", () => {
    expect(memoryDayLabel(monthMemory)).toBeNull();
  });

  test("degrades to no label rather than to Invalid DateTime", () => {
    expect(memoryDayLabel({ ...dayMemory, date: "not-a-date" })).toBeNull();
  });
});
