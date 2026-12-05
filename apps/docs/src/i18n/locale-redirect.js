const STORAGE_KEY = "librephotos-docs-locale";
const CHOICE_PARAM = "locale";
const CHOICE_VALUE = "chosen";
const REVEAL_AFTER_MS = 3000;

const ENGLISH_ONLY = ["docs/development"];

function planLocale(page) {
  const params = new URLSearchParams(page.search);
  if (params.get(page.choiceParam) === page.choiceValue) {
    params.delete(page.choiceParam);
    const rest = params.toString();
    return { store: page.locale, replace: `${page.path}${rest ? `?${rest}` : ""}${page.hash}` };
  }
  if (page.locale !== page.defaultLocale || !page.path.startsWith(page.baseUrl)) {
    return {};
  }
  const rest = page.path.slice(page.baseUrl.length);
  const under = (prefix) => rest === prefix || rest.startsWith(`${prefix}/`);
  if (page.locales.some(under) || page.englishOnly.some(under)) {
    return {};
  }
  const robot = /bot|crawl|spider|slurp|archiver|facebookexternalhit|embedly|lighthouse|headless|prerender/i;
  if (page.webdriver || robot.test(page.userAgent)) {
    return {};
  }
  const target = (locale) => `${page.baseUrl}${locale}/${rest}${page.search}${page.hash}`;
  if (page.stored) {
    return page.stored !== page.defaultLocale && page.locales.includes(page.stored)
      ? { redirect: target(page.stored) }
      : {};
  }
  const preferred = page.languages
    .map((language) => language.toLowerCase().split("-")[0])
    .find((language) => page.locales.includes(language));
  if (!preferred || preferred === page.defaultLocale) {
    return {};
  }
  return { store: preferred, redirect: target(preferred) };
}

function applyLocalePlan(plan, site) {
  try {
    const storage = window.localStorage;
    const result = plan({
      ...site,
      path: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
      languages: navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""],
      stored: storage.getItem(site.storageKey),
      userAgent: navigator.userAgent,
      webdriver: navigator.webdriver === true,
    });
    if (result.store) {
      storage.setItem(site.storageKey, result.store);
    }
    if (result.replace) {
      window.history.replaceState(window.history.state, "", result.replace);
    }
    if (result.redirect) {
      const root = document.documentElement;
      root.style.visibility = "hidden";
      window.setTimeout(() => {
        root.style.visibility = "";
      }, site.revealAfterMs);
      window.location.replace(result.redirect);
    }
  } catch {
    return;
  }
}

function localeRedirectScript({ locale, defaultLocale, locales, baseUrl }) {
  const site = {
    locale,
    defaultLocale,
    locales,
    baseUrl,
    englishOnly: ENGLISH_ONLY,
    storageKey: STORAGE_KEY,
    choiceParam: CHOICE_PARAM,
    choiceValue: CHOICE_VALUE,
    revealAfterMs: REVEAL_AFTER_MS,
  };
  return `(${applyLocalePlan.toString()})(${planLocale.toString()}, ${JSON.stringify(site)});`;
}

module.exports = { CHOICE_PARAM, CHOICE_VALUE, ENGLISH_ONLY, STORAGE_KEY, localeRedirectScript, planLocale };
