import i18n, { type FormatterModule } from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import { onPreferencesChange, preferences, type LanguageChoice } from "../db/preferences";
import de from "../locales/de/translation.json";
import en from "../locales/en/translation.json";
import fr from "../locales/fr/translation.json";

export const LANGUAGES = ["en", "de", "fr"] as const;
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

function englishIn(tag: string | undefined): string {
  if (tag === undefined) return "en";
  try {
    const region = new Intl.Locale(tag.replaceAll("_", "-")).maximize().region;
    if (region === undefined) return "en";
    return Intl.DateTimeFormat.supportedLocalesOf(`en-${region}`)[0] ?? "en";
  } catch {
    return "en";
  }
}

export function formatLocaleFor(language: Language, choice: LanguageChoice, system: readonly string[]): string {
  const regional = system.find(tag => baseOf(tag) === language);
  if (regional !== undefined) return canonical(regional) ?? language;
  const fellBack = choice === "system" && !system.some(tag => isLanguage(baseOf(tag)));
  return fellBack ? englishIn(system[0]) : language;
}

const pinnedForTests = import.meta.env.MODE === "test";

const wanted = (): Language => (pinnedForTests ? "en" : resolveLanguage(preferences().language, systemLanguages()));

export function intlLocale(): Language {
  const current = i18n.resolvedLanguage ?? "en";
  return isLanguage(current) ? current : "en";
}

let formatInputs = "";
let formatTag = "en";

export function formatLocale(): string {
  const language = intlLocale();
  const choice = preferences().language;
  const system = systemLanguages();
  const inputs = [language, choice, ...system].join("|");
  if (inputs !== formatInputs) {
    formatInputs = inputs;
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
  resources: { en: { translation: en }, de: { translation: de }, fr: { translation: fr } },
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

let notifiedFormat = formatLocale();

i18n.on("languageChanged", () => {
  notifiedFormat = formatLocale();
});

export function refreshLanguage(): void {
  const next = wanted();
  if (next !== i18n.resolvedLanguage) {
    void i18n.changeLanguage(next);
    return;
  }
  if (formatLocale() !== notifiedFormat) i18n.emit("languageChanged", next);
}

export function followLanguage(): () => void {
  if (typeof document !== "undefined") document.documentElement.lang = intlLocale();
  notifiedFormat = formatLocale();
  const offPreferences = onPreferencesChange(refreshLanguage);
  window.addEventListener("languagechange", refreshLanguage);
  return () => {
    offPreferences();
    window.removeEventListener("languagechange", refreshLanguage);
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

export function useFormatLocale(): string {
  useTranslation();
  return formatLocale();
}

export default i18n;
