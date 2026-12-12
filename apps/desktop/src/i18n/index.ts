import i18n, { type FormatterModule } from "i18next";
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

const baseOf = (tag: string): string => tag.split(/[-_]/)[0]?.toLowerCase() ?? "";

export function resolveLanguage(choice: LanguageChoice, system: readonly string[]): Language {
  if (choice !== "system") return choice;
  for (const tag of system) {
    const base = baseOf(tag);
    if (isLanguage(base)) return base;
  }
  return "en";
}

function canonical(tag: string): string | null {
  try {
    return Intl.getCanonicalLocales(tag.replaceAll("_", "-"))[0] ?? null;
  } catch {
    return null;
  }
}

export function formatLocaleFor(language: Language, choice: LanguageChoice, system: readonly string[]): string {
  const regional = system.find(tag => baseOf(tag) === language);
  if (regional !== undefined) return canonical(regional) ?? language;
  const fellBack = choice === "system" && !system.some(tag => isLanguage(baseOf(tag)));
  const own = fellBack ? system[0] : undefined;
  return (own !== undefined ? canonical(own) : null) ?? language;
}

const pinnedForTests = import.meta.env.MODE === "test";

const wanted = (): Language => (pinnedForTests ? "en" : resolveLanguage(preferences().language, systemLanguages()));

export function intlLocale(): Language {
  const current = i18n.resolvedLanguage ?? "en";
  return isLanguage(current) ? current : "en";
}

let formatInputs: { language: Language; choice: LanguageChoice; system: readonly string[] } | null = null;
let formatTag = "en";

export function formatLocale(): string {
  const language = intlLocale();
  const choice = preferences().language;
  const system = systemLanguages();
  if (formatInputs?.language !== language || formatInputs.choice !== choice || formatInputs.system !== system) {
    formatInputs = { language, choice, system };
    formatTag = formatLocaleFor(language, choice, system);
  }
  return formatTag;
}

const countFormats = new Map<string, Intl.NumberFormat>();

export function formatCount(value: number): string {
  const tag = formatLocale();
  let format = countFormats.get(tag);
  if (!format) {
    format = new Intl.NumberFormat(tag);
    countFormats.set(tag, format);
  }
  return format.format(value);
}

const groupedNumbers: FormatterModule = {
  type: "formatter",
  init: () => undefined,
  add: () => undefined,
  addCached: () => undefined,
  format: (value: unknown) => (typeof value === "number" ? formatCount(value) : value === undefined || value === null ? "" : String(value)),
};

void i18n.use(initReactI18next).use(groupedNumbers).init({
  resources: { en: { translation: en }, de: { translation: de } },
  lng: wanted(),
  fallbackLng: "en",
  supportedLngs: LANGUAGES,
  initAsync: false,
  interpolation: { escapeValue: false, alwaysFormat: true },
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
