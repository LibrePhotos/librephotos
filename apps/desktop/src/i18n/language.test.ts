import { afterEach, describe, expect, it } from "vitest";
import { exifLabel, exifValue } from "../lib/exifText";
import { formatBytes, formatDate, formatNumber } from "../lib/format";
import { searchChips } from "../library/searchModel";
import { RANGE_FIELDS, presetLabel } from "../library/searchRanges";
import { describeFilter, NO_LIBRARY_FILTER } from "../library/viewOptions";
import i18n, { intlLocale, resolveLanguage, t } from ".";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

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
  });

  it("translates the EXIF labels and flash values the native side reads in English", async () => {
    await i18n.changeLanguage("de");
    expect(exifLabel("White balance")).toBe(t("exif.whitebalance"));
    expect(exifLabel("Lens profile")).toBe("Lens profile");
    expect(exifValue("Flash", "Fired (auto), red-eye reduction")).toBe(t("exifLabels.flash.redEye", { flash: t("exifLabels.flash.firedAuto") }));
    expect(exifValue("Flash", "Strobe")).toBe("Strobe");
    expect(exifValue("Model", "Off")).toBe("Off");
  });
});
