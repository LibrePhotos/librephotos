import { createInstance } from "i18next";
import { en } from "@/i18n/locales/en";
import { ageAt, ageToday, dayKey, parseBirthDate } from "./personAge";

describe("personAge", () => {
  it("counts whole years, months and days from the birth day", () => {
    expect(ageAt("2019-05-03", { year: 2025, month: 5, day: 2 })).toMatchObject({ years: 5, months: 71 });
    expect(ageAt("2019-05-03", { year: 2025, month: 5, day: 3 })).toMatchObject({ years: 6, months: 72 });
    expect(ageAt("2025-05-03", { year: 2025, month: 5, day: 3 })).toEqual({ years: 0, months: 0, days: 0 });
    expect(ageAt("2025-05-04", { year: 2025, month: 5, day: 3 })).toBeNull();
  });

  it("refuses days that do not exist", () => {
    expect(parseBirthDate("2019-02-30")).toBeNull();
    expect(parseBirthDate("2019-5-3")).toBeNull();
    expect(parseBirthDate("2020-02-29")).toEqual({ year: 2020, month: 2, day: 29 });
  });

  it("writes a picked day as the server's YYYY-MM-DD", () => {
    expect(dayKey(new Date(2019, 4, 3, 23, 30))).toBe("2019-05-03");
  });

  it("says the age in its largest unit", async () => {
    const i18n = createInstance();
    await i18n.init({ lng: "en", resources: { en: { translation: en } } });
    expect(ageToday(i18n.t, { years: 6, months: 72, days: 2192 })).toBe("6 years old");
    expect(ageToday(i18n.t, { years: 0, months: 1, days: 31 })).toBe("1 month old");
    expect(ageToday(i18n.t, { years: 0, months: 0, days: 12 })).toBe("12 days old");
    expect(ageToday(i18n.t, { years: 0, months: 0, days: 0 })).toBe("Newborn");
  });
});
