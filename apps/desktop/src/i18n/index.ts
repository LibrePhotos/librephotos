import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import { onPreferencesChange, preferences, type LanguageChoice } from "../db/preferences";
import de from "../locales/de/translation.json";
import en from "../locales/en/translation.json";

export const LANGUAGES = ["en", "de"] as const;
export type Language = (typeof LANGUAGES)[number];

const isLanguage = (code: string): code is Language => (LANGUAGES as readonly string[]).includes(code);

export function systemLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}

export function resolveLanguage(choice: LanguageChoice, system: readonly string[]): Language {
  if (choice !== "system") return choice;
  for (const tag of system) {
    const base = tag.split(/[-_]/)[0]?.toLowerCase() ?? "";
    if (isLanguage(base)) return base;
  }
  return "en";
}

const pinnedForTests = import.meta.env.MODE === "test";

const wanted = (): Language => (pinnedForTests ? "en" : resolveLanguage(preferences().language, systemLanguages()));

export function intlLocale(): Language {
  const current = i18n.resolvedLanguage ?? "en";
  return isLanguage(current) ? current : "en";
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, de: { translation: de } },
  lng: wanted(),
  fallbackLng: "en",
  supportedLngs: LANGUAGES,
  initAsync: false,
  interpolation: { escapeValue: false },
});

type LanguageListener = (language: Language) => void;
const listeners = new Set<LanguageListener>();

export function onLanguageChange(listener: LanguageListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

i18n.on("languageChanged", () => {
  const language = intlLocale();
  if (typeof document !== "undefined") document.documentElement.lang = language;
  for (const listener of listeners) listener(language);
});

export function followLanguage(): () => void {
  const apply = () => {
    const next = wanted();
    if (next !== i18n.resolvedLanguage) void i18n.changeLanguage(next);
  };
  if (typeof document !== "undefined") document.documentElement.lang = intlLocale();
  const offPreferences = onPreferencesChange(apply);
  window.addEventListener("languagechange", apply);
  return () => {
    offPreferences();
    window.removeEventListener("languagechange", apply);
  };
}

export const t = i18n.t.bind(i18n);

export function useT(): typeof t {
  useTranslation();
  return t;
}

export function useLanguage(): Language {
  useTranslation();
  return intlLocale();
}

export default i18n;
