import { formatBytes, formatDayHeading, formatDuration, formatFullDate, formatMonthHeading, intlLocale } from "./format";

describe("formatBytes", () => {
  it("formats byte sizes with sensible units", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-5)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1000)).toBe("1 kB");
    expect(formatBytes(1536)).toBe("1.54 kB");
    expect(formatBytes(999_960)).toBe("1 MB");
    expect(formatBytes(1_840_000_000_000)).toBe("1.84 TB");
    expect(formatBytes(2_000_000_000_000)).toBe("2 TB");
  });
});

/**
 * Timeline headers used to render the raw `bucket_day` column ("2026-07-24").
 * These pin the shape users actually see, including the non-English case — the
 * app ships 33 locales, so anything hardcoded to English is a bug.
 */
describe("formatDayHeading", () => {
  const now = new Date(2026, 6, 24); // Fri 24 July 2026, local
  const labels = { today: "Today", yesterday: "Yesterday" };

  it("names today and yesterday", () => {
    expect(formatDayHeading("2026-07-24", { now, labels, locale: "en-US" })).toBe("Today");
    expect(formatDayHeading("2026-07-23", { now, labels, locale: "en-US" })).toBe("Yesterday");
  });

  it("uses weekday + day + month inside the current year", () => {
    expect(formatDayHeading("2026-03-05", { now, labels, locale: "en-US" })).toBe("Thu, Mar 5");
  });

  it("adds the year for earlier years", () => {
    expect(formatDayHeading("2019-12-31", { now, labels, locale: "en-US" })).toBe("Tue, Dec 31, 2019");
  });

  it("respects the active locale", () => {
    expect(formatDayHeading("2026-03-05", { now, labels, locale: "de-DE" })).toBe("Do., 5. März");
    expect(formatDayHeading("2019-12-31", { now, labels, locale: "fr-FR" })).toBe("mar. 31 déc. 2019");
  });

  it("parses the day key as a local date, not UTC", () => {
    // A UTC parse would shift this to the 4th in any western timezone.
    expect(formatDayHeading("2026-03-05", { now, locale: "en-US" })).toContain("Mar 5");
  });

  it("falls back to the raw key rather than rendering 'Invalid Date'", () => {
    expect(formatDayHeading("not-a-day", { now, labels })).toBe("not-a-day");
  });

  it("shows the absolute date when no Today/Yesterday words are supplied", () => {
    expect(formatDayHeading("2026-07-24", { now, locale: "en-US" })).toBe("Fri, Jul 24");
  });
});

describe("formatDuration", () => {
  it("formats a video length as m:ss or h:mm:ss", () => {
    expect(formatDuration(15_000)).toBe("0:15");
    expect(formatDuration(65_400)).toBe("1:05");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
  });

  it("is empty when the length is unknown", () => {
    expect(formatDuration(null)).toBe("");
    expect(formatDuration(0)).toBe("");
  });
});

describe("formatMonthHeading", () => {
  it("formats a month bucket as month + year", () => {
    expect(formatMonthHeading("2026-07", { locale: "en-US" })).toBe("July 2026");
    expect(formatMonthHeading("2026-07-24", { locale: "en-US" })).toBe("July 2026");
    expect(formatMonthHeading("2026-07", { locale: "de-DE" })).toBe("Juli 2026");
  });

  it("returns the input unchanged when it is not a month key", () => {
    expect(formatMonthHeading("nope")).toBe("nope");
  });
});

describe("formatFullDate", () => {
  it("formats an ISO timestamp with date and time", () => {
    const out = formatFullDate("2024-01-03T10:05:00", { locale: "en-US" });
    expect(out).toContain("January 3, 2024");
    expect(out).toMatch(/10:05/);
  });

  it("formats an ms epoch and a day key", () => {
    expect(formatFullDate(new Date(2024, 0, 3, 10, 5).getTime(), { locale: "en-US" })).toContain(
      "January 3, 2024"
    );
    expect(formatFullDate("2024-01-03", { locale: "en-US", withTime: false })).toBe("January 3, 2024");
  });

  it("returns an empty string for missing or unparseable values", () => {
    expect(formatFullDate(null)).toBe("");
    expect(formatFullDate(undefined)).toBe("");
    expect(formatFullDate("")).toBe("");
    expect(formatFullDate("garbage")).toBe("");
  });
});

/**
 * The app's locale codes are Weblate's (`zh_Hans`, `pt_BR`), which `Intl`
 * rejects with a RangeError. The language is persisted, so an unhandled one
 * would break every timeline header on every start.
 */
describe("intlLocale", () => {
  it("converts Weblate codes to BCP-47", () => {
    expect(intlLocale("zh_Hans")).toBe("zh-Hans");
    expect(intlLocale("pt_BR")).toBe("pt-BR");
    expect(intlLocale("de")).toBe("de");
  });

  it("falls back to the runtime locale for missing or invalid codes", () => {
    expect(intlLocale(undefined)).toBeUndefined();
    expect(intlLocale("not a locale!")).toBeUndefined();
  });

  it("lets every formatter take a Weblate code without throwing", () => {
    expect(formatMonthHeading("2026-07", { locale: "nb_NO" })).toMatch(/2026/);
    expect(formatFullDate("2026-07-24", { locale: "zh_Hant" })).not.toBe("");
    expect(formatDayHeading("2026-03-05", { locale: "pt_BR", now: new Date(2026, 6, 24) })).not.toBe("");
  });
});
