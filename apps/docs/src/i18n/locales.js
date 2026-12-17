const DEFAULT_LOCALE = "en";

const localeConfigs = {
  en: { label: "English", htmlLang: "en" },
  de: { label: "Deutsch", htmlLang: "de" },
  fr: { label: "Français", htmlLang: "fr" },
};

const LOCALES = Object.keys(localeConfigs);

function localeBase(locale) {
  return locale === DEFAULT_LOCALE ? "/" : `/${locale}/`;
}

module.exports = { DEFAULT_LOCALE, LOCALES, localeBase, localeConfigs };
