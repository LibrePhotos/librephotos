import { I18nManager } from "react-native";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { BUNDLED_TRANSLATIONS, isRTL, pickableLocale } from "./locales";
import { useSettingsStore } from "@/stores/settings";

export { AVAILABLE_LOCALES, PICKABLE_LOCALES, isRTL, pickableLocale } from "./locales";

/**
 * i18next scaffold. Only English is bundled today; additional locales are
 * pulled from Weblate in a later phase and registered here. `compatibilityJSON:
 * "v4"` keeps plural rules aligned with the web frontend. The initial language
 * is the persisted preference (read synchronously by the settings store), so a
 * restart comes back in the language the user picked, without an English frame.
 */
export const defaultNS = "translation";

function alignDirection(code: string, always: boolean): void {
  const rtl = isRTL(code);
  if (!always && I18nManager.isRTL === rtl) return;
  try {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
  } catch {
    return;
  }
}

export function startupLocale(): string {
  const stored = useSettingsStore.getState().locale;
  const locale = pickableLocale(stored);
  if (locale !== stored) {
    useSettingsStore.getState().setLocale(locale);
    alignDirection(locale, true);
  }
  return locale;
}

if (!i18n.isInitialized) {
  // eslint-disable-next-line import/no-named-as-default-member
  void i18n.use(initReactI18next).init({
    resources: Object.fromEntries(Object.entries(BUNDLED_TRANSLATIONS).map(([code, translation]) => [code, { translation }])),
    lng: startupLocale(),
    fallbackLng: "en",
    defaultNS,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}

/**
 * Switch the active UI language and align the RTL layout direction. RTL takes
 * effect fully after an app reload (I18nManager), but the flag is set eagerly so
 * new mounts lay out correctly.
 */
export async function changeAppLanguage(code: string): Promise<void> {
  const locale = pickableLocale(code);
  // eslint-disable-next-line import/no-named-as-default-member
  await i18n.changeLanguage(locale);
  alignDirection(locale, false);
}

export default i18n;
