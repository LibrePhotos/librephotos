import assert from "node:assert/strict";
import vm from "node:vm";
import { describe, it } from "node:test";
import redirect from "../src/i18n/locale-redirect.js";

const { CHOICE_PARAM, CHOICE_VALUE, ENGLISH_ONLY, STORAGE_KEY, localeRedirectScript, planLocale } = redirect;

const SITE = {
  locale: "en",
  defaultLocale: "en",
  locales: ["en", "de", "fr"],
  baseUrl: "/",
  englishOnly: ENGLISH_ONLY,
  storageKey: STORAGE_KEY,
  choiceParam: CHOICE_PARAM,
  choiceValue: CHOICE_VALUE,
};

const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";

const page = (fields) => ({
  ...SITE,
  path: "/docs/intro",
  search: "",
  hash: "",
  languages: ["de-DE", "de", "en"],
  stored: null,
  userAgent: FIREFOX,
  webdriver: false,
  ...fields,
});

describe("planLocale", () => {
  it("sends a first visitor who prefers German to the German page once, and remembers it", () => {
    assert.deepEqual(planLocale(page({ search: "?q=1", hash: "#demo" })), {
      store: "de",
      redirect: "/de/docs/intro?q=1#demo",
    });
    assert.deepEqual(planLocale(page({ path: "/" })), { store: "de", redirect: "/de/" });
  });

  it("sends a first visitor who prefers French to the French page", () => {
    assert.deepEqual(planLocale(page({ languages: ["fr-FR", "fr", "en"], hash: "#demo" })), {
      store: "fr",
      redirect: "/fr/docs/intro#demo",
    });
    assert.deepEqual(planLocale(page({ languages: ["fr-CA"], path: "/" })), { store: "fr", redirect: "/fr/" });
  });

  it("follows the order of the browser languages", () => {
    assert.deepEqual(planLocale(page({ languages: ["en-US", "de"] })), {});
    assert.deepEqual(planLocale(page({ languages: ["fr-FR", "de-AT"] })).store, "fr");
    assert.deepEqual(planLocale(page({ languages: ["it-IT", "de-AT"] })).store, "de");
    assert.deepEqual(planLocale(page({ languages: ["it-IT"] })), {});
  });

  it("follows a remembered language on every English page, and stays on English when English is remembered", () => {
    assert.deepEqual(planLocale(page({ stored: "de", path: "/docs/user-guide/upload", hash: "#x" })), {
      redirect: "/de/docs/user-guide/upload#x",
    });
    assert.deepEqual(planLocale(page({ stored: "en" })), {});
    assert.deepEqual(planLocale(page({ stored: "en", languages: ["de"] })), {});
    assert.deepEqual(planLocale(page({ stored: "fr", path: "/docs/user-guide/upload" })), {
      redirect: "/fr/docs/user-guide/upload",
    });
    assert.deepEqual(planLocale(page({ stored: "it" })), {});
  });

  it("never redirects English-only pages or paths that already carry a language", () => {
    assert.deepEqual(planLocale(page({ path: "/docs/development/dev-install" })), {});
    assert.deepEqual(planLocale(page({ path: "/docs/development" })), {});
    assert.deepEqual(planLocale(page({ path: "/docs/development/", stored: "de" })), {});
    assert.deepEqual(planLocale(page({ path: "/de/no-such-page" })), {});
    assert.deepEqual(planLocale(page({ path: "/de/no-such-page", stored: "de" })), {});
    assert.deepEqual(planLocale(page({ path: "/fr/no-such-page", stored: "de" })), {});
    assert.deepEqual(planLocale(page({ path: "/docs/developments" })).redirect, "/de/docs/developments");
  });

  it("never redirects from a translated page, so it cannot loop", () => {
    assert.deepEqual(planLocale(page({ locale: "de", path: "/de/docs/intro" })), {});
    assert.deepEqual(planLocale(page({ locale: "fr", path: "/fr/docs/intro", stored: "de" })), {});
  });

  it("never redirects crawlers or automated browsers", () => {
    assert.deepEqual(planLocale(page({ userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" })), {});
    assert.deepEqual(planLocale(page({ userAgent: "Mozilla/5.0 HeadlessChrome/131.0" })), {});
    assert.deepEqual(planLocale(page({ webdriver: true })), {});
    assert.deepEqual(planLocale(page({ webdriver: true, stored: "de" })), {});
  });

  it("remembers a choice from the language menu and removes it from the address", () => {
    assert.deepEqual(planLocale(page({ search: `?q=fotos&${CHOICE_PARAM}=${CHOICE_VALUE}`, hash: "#x" })), {
      store: "en",
      replace: "/docs/intro?q=fotos#x",
    });
    assert.deepEqual(
      planLocale(
        page({ locale: "de", path: "/de/docs/intro", search: `?${CHOICE_PARAM}=${CHOICE_VALUE}`, stored: "en" }),
      ),
      { store: "de", replace: "/de/docs/intro" },
    );
  });
});

function runScript({
  locale = "en",
  path = "/docs/intro",
  search = "",
  stored = null,
  languages = ["de-DE"],
  storage = true,
}) {
  const values = new Map(stored ? [[STORAGE_KEY, stored]] : []);
  const calls = { replaced: [], redirected: [] };
  const window = {
    localStorage: storage
      ? { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
      : undefined,
    location: { pathname: path, search, hash: "", replace: (url) => calls.redirected.push(url) },
    history: { state: null, replaceState: (_state, _title, url) => calls.replaced.push(url) },
    setTimeout: () => 0,
  };
  const context = {
    URLSearchParams,
    window,
    navigator: { languages, language: languages[0], userAgent: FIREFOX, webdriver: false },
    document: { documentElement: { style: { visibility: "" } } },
  };
  if (!storage) {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("SecurityError");
      },
    });
  }
  vm.runInNewContext(
    localeRedirectScript({ locale, defaultLocale: "en", locales: ["en", "de", "fr"], baseUrl: "/" }),
    context,
  );
  return {
    ...calls,
    stored: values.get(STORAGE_KEY) ?? null,
    hidden: context.document.documentElement.style.visibility,
  };
}

describe("localeRedirectScript", () => {
  it("redirects once in a browser and hides the English page while it goes", () => {
    const first = runScript({});
    assert.deepEqual(first.redirected, ["/de/docs/intro"]);
    assert.equal(first.stored, "de");
    assert.equal(first.hidden, "hidden");
    const next = runScript({ path: "/docs/user-guide/upload", stored: first.stored });
    assert.deepEqual(next.redirected, ["/de/docs/user-guide/upload"]);
    assert.deepEqual(runScript({ stored: "en" }).redirected, []);
    assert.deepEqual(runScript({ path: "/de/docs/intro", stored: first.stored }).redirected, []);
    const french = runScript({ languages: ["fr-FR", "en"] });
    assert.deepEqual(french.redirected, ["/fr/docs/intro"]);
    assert.equal(french.stored, "fr");
  });

  it("does nothing on the German page and nothing without storage", () => {
    assert.deepEqual(runScript({ locale: "de", path: "/de/docs/intro" }).redirected, []);
    assert.deepEqual(runScript({ storage: false }).redirected, []);
  });

  it("stores the language menu choice and cleans the address", () => {
    const chosen = runScript({ search: `?${CHOICE_PARAM}=${CHOICE_VALUE}`, stored: "de" });
    assert.equal(chosen.stored, "en");
    assert.deepEqual(chosen.replaced, ["/docs/intro"]);
    assert.deepEqual(chosen.redirected, []);
  });
});
