import { afterEach, describe, expect, it, vi } from "vitest";
import { exifLabel, exifValue } from "../lib/exifText";
import { formatBytes, formatDate, formatNumber } from "../lib/format";
import { searchChips } from "../library/searchModel";
import { RANGE_FIELDS, presetLabel } from "../library/searchRanges";
import { openedLabel } from "../library/searchSuggestions";
import { hostOf } from "../library/host";
import { describeFilter, NO_LIBRARY_FILTER } from "../library/viewOptions";
import i18n, { formatLocale, formatLocaleFor, intlLocale, onLanguageChange, refreshLanguage, resolveLanguage, t } from ".";

afterEach(async () => {
  vi.restoreAllMocks();
  await i18n.changeLanguage("en");
});

const systemLanguages = (tags: readonly string[]) => vi.spyOn(navigator, "languages", "get").mockReturnValue(tags);

describe("the app language", () => {
  it("follows the system language unless English or German was chosen", () => {
    expect(resolveLanguage("system", ["de-AT", "en-US"])).toBe("de");
    expect(resolveLanguage("system", ["fr-FR", "de-DE"])).toBe("de");
    expect(resolveLanguage("system", ["fr-FR", "es"])).toBe("en");
    expect(resolveLanguage("system", [])).toBe("en");
    expect(resolveLanguage("en", ["de-DE"])).toBe("en");
    expect(resolveLanguage("de", ["en-US"])).toBe("de");
  });

  it("switches text, plurals and number formats together", async () => {
    expect(t("count.photos", { count: 1234 })).toBe("1,234 photos");
    await i18n.changeLanguage("de");
    expect(intlLocale()).toBe("de");
    expect(t("count.photos", { count: 1 })).toBe("1 Foto");
    expect(t("count.photos", { count: 1234 })).toBe("1.234 Fotos");
    expect(formatNumber(1.5, 2)).toBe("1,50");
    expect(formatBytes(1536)).toBe("1,50 KB");
    expect(describeFilter({ ...NO_LIBRARY_FILTER, media: "photos", favorites: true })).toBe("Fotos, nur Favoriten");
  });

  it("formats in the system's region of the chosen language, and in English with the system's region when it fell back to English", () => {
    expect(formatLocaleFor("en", "system", ["en-GB", "de-DE"])).toBe("en-GB");
    expect(formatLocaleFor("de", "system", ["de-CH", "en-US"])).toBe("de-CH");
    expect(formatLocaleFor("de", "de", ["en-AU", "de-AT"])).toBe("de-AT");
    expect(formatLocaleFor("en", "system", ["fr-FR", "es"])).toBe("en-FR");
    expect(formatLocaleFor("en", "system", ["ar-EG"])).toBe("en-EG");
    expect(formatLocaleFor("en", "system", ["fr"])).toBe("en-FR");
    expect(formatLocaleFor("en", "system", ["not a tag"])).toBe("en");
    expect(formatLocaleFor("en", "en", ["fr-FR"])).toBe("en");
    expect(formatLocaleFor("de", "de", ["en-IN"])).toBe("de");
    expect(formatLocaleFor("en", "system", ["en_GB"])).toBe("en-GB");
    expect(formatLocaleFor("en", "system", [])).toBe("en");
  });

  it("gives a British system its own dates, and a French one English words in French formats", () => {
    const day = new Date(Date.UTC(2024, 11, 24, 12));
    const options: Intl.DateTimeFormatOptions = { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" };
    systemLanguages(["en-GB"]);
    expect(formatDate(day, options)).toBe("24 December 2024");
    systemLanguages(["fr-FR"]);
    expect(formatDate(day, options)).toBe("24 December 2024");
    expect(formatDate(day, { timeZone: "UTC" })).toBe("24/12/2024");
    expect(t("count.photos", { count: 1234 })).toBe("1\u202f234 photos");
    expect(describeFilter({ ...NO_LIBRARY_FILTER, media: "photos", favorites: true })).toBe("photos, favourites only");
  });

  it("keeps Latin digits and the Gregorian year on Arabic, Thai and Persian systems", () => {
    const day = new Date(Date.UTC(2024, 11, 24, 12));
    const options: Intl.DateTimeFormatOptions = { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" };
    for (const tag of ["ar-EG", "th-TH", "fa-IR"]) {
      systemLanguages([tag]);
      expect(t("count.photos", { count: 1234 })).toBe("1,234 photos");
      expect(formatDate(day, options)).toBe("December 24, 2024");
    }
  });

  it("tells listeners when only the regional format changes", () => {
    systemLanguages(["en-US"]);
    refreshLanguage();
    const heard = vi.fn();
    const off = onLanguageChange(heard);
    systemLanguages(["en-GB"]);
    refreshLanguage();
    off();
    expect(formatLocale()).toBe("en-GB");
    expect(heard).toHaveBeenCalledWith("en");
  });

  it("reuses the format locale while the system list keeps its tags", () => {
    const tags = vi.spyOn(navigator, "languages", "get").mockImplementation(() => ["en-GB"]);
    const canonicalize = vi.spyOn(Intl, "getCanonicalLocales");
    formatLocale();
    canonicalize.mockClear();
    expect(formatLocale()).toBe("en-GB");
    expect(formatLocale()).toBe("en-GB");
    expect(tags).toHaveBeenCalled();
    expect(canonicalize).not.toHaveBeenCalled();
  });

  it("groups the digits of every count, also where the text has no number format", async () => {
    expect(t("searchfilter.activecount", { count: 1234 })).toBe("1,234 filters active");
    await i18n.changeLanguage("de");
    expect(t("searchfilter.activecount", { count: 1234 })).toBe("1.234 Filter aktiv");
  });

  it("formats dates in the chosen language, not the machine's", async () => {
    const day = new Date(Date.UTC(2024, 11, 24, 12));
    const options: Intl.DateTimeFormatOptions = { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" };
    expect(formatDate(day, options)).toBe("December 24, 2024");
    await i18n.changeLanguage("de");
    expect(formatDate(day, options)).toBe("24. Dezember 2024");
  });

  it("words search filters and their numbers in the chosen language", async () => {
    await i18n.changeLanguage("de");
    const chips = searchChips({ iso: { min: 400, max: 1600 }, rating: 1, takenAfter: "2024-12-24", extension: "cr3" }).map(c => c.label);
    expect(chips).toEqual(["ISO 400 bis 1.600", "1 Stern oder mehr", "Aufgenommen ab 24. Dez. 2024", ".cr3-Dateien"]);
    const shutter = RANGE_FIELDS.find(f => f.id === "shutter");
    expect(shutter && presetLabel(shutter, { min: 1 })).toBe("1 s oder länger");
    expect(openedLabel({ kind: "place", id: 2, title: "Berlin" })).toBe("Ort: Berlin");
    expect(openedLabel({ kind: "thing", id: 3, title: "Hund" })).toBe("Ding: Hund");
  });

  it("names a server without an address so every German case reads right", async () => {
    await i18n.changeLanguage("de");
    expect(t("server.connectedTo", { host: hostOf(null) })).toBe("Verbunden mit LibrePhotos");
    expect(t("library.asking", { host: hostOf(null) })).toBe("LibrePhotos wird gefragt…");
    expect(hostOf("https://photos.example.org/api")).toBe("photos.example.org");
  });

  it("translates the EXIF labels and flash values the native side reads in English", async () => {
    await i18n.changeLanguage("de");
    expect(exifLabel("White balance")).toBe(t("exif.whitebalance"));
    expect(exifLabel("Lens profile")).toBe("Lens profile");
    expect(exifLabel("35 mm equivalent")).toBe("Kleinbildäquivalent");
    expect(exifValue("Flash", "Fired (auto), red-eye reduction")).toBe(t("exifLabels.flash.redEye", { flash: t("exifLabels.flash.firedAuto") }));
    expect(exifValue("Flash", "Strobe")).toBe("Strobe");
    expect(exifValue("Model", "Off")).toBe("Off");
  });
});
