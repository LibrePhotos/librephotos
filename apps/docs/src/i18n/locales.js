const DEFAULT_LOCALE = "en";

const localeConfigs = {
  en: { label: "English", htmlLang: "en" },
  de: { label: "Deutsch", htmlLang: "de" },
};

const LOCALES = Object.keys(localeConfigs);

const DEVELOPMENT_INDEX = "development/index";

function localeBase(locale) {
  return locale === DEFAULT_LOCALE ? "/" : `/${locale}/`;
}

function isDevelopmentCategory(item) {
  return item.type === "category" && item.link?.type === "doc" && item.link.id === DEVELOPMENT_INDEX;
}

function withoutDevelopment(items) {
  return items.filter((item) => !isDevelopmentCategory(item));
}

function sidebarItemsFor(locale) {
  return async ({ defaultSidebarItemsGenerator, ...args }) => {
    const items = await defaultSidebarItemsGenerator(args);
    return locale === DEFAULT_LOCALE ? items : withoutDevelopment(items);
  };
}

module.exports = { DEFAULT_LOCALE, LOCALES, localeBase, localeConfigs, sidebarItemsFor, withoutDevelopment };
