import { I18nManager } from "react-native";
import { useSettingsStore } from "@/stores/settings";
import i18n, { changeAppLanguage, startupLocale } from "@/i18n";

describe("app language", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    useSettingsStore.setState({ locale: "en" });
  });

  it("moves a stored language without a bundle back to English, left to right", () => {
    const forceRTL = jest.spyOn(I18nManager, "forceRTL");
    useSettingsStore.setState({ locale: "ar" });
    expect(startupLocale()).toBe("en");
    expect(useSettingsStore.getState().locale).toBe("en");
    expect(forceRTL).toHaveBeenCalledWith(false);
  });

  it("keeps a stored language that has a bundle", () => {
    const forceRTL = jest.spyOn(I18nManager, "forceRTL");
    useSettingsStore.setState({ locale: "en" });
    expect(startupLocale()).toBe("en");
    expect(forceRTL).not.toHaveBeenCalled();
  });

  it("keeps German and French and shows their text", async () => {
    useSettingsStore.setState({ locale: "fr" });
    expect(startupLocale()).toBe("fr");
    await changeAppLanguage("de");
    expect(i18n.language).toBe("de");
    expect(i18n.t("common.cancel")).toBe("Abbrechen");
    await changeAppLanguage("fr");
    expect(i18n.t("common.cancel")).toBe("Annuler");
    await changeAppLanguage("en");
  });

  it("switches to English when asked for a language without a bundle", async () => {
    await changeAppLanguage("ur");
    expect(i18n.language).toBe("en");
  });
});
