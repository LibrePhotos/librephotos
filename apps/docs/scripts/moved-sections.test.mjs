import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import sections from "../src/links/moved-sections.js";
import locales from "../src/i18n/locales.js";

const { movedSectionUrl } = sections;
const site = fileURLToPath(new URL("..", import.meta.url));
const moved = JSON.parse(readFileSync(`${site}/src/data/moved-anchors.json`, "utf8"));
const english = `${site}/docs`;
const trees = Object.fromEntries(
  locales.LOCALES.map((locale) => [
    locale,
    locale === locales.DEFAULT_LOCALE ? english : `${site}/i18n/${locale}/docusaurus-plugin-content-docs/current`,
  ]),
);

function headingIds(tree, page) {
  const name = page.replace(/^docs\//, "");
  const candidates = (dir) => [`${dir}/${name}.md`, `${dir}/${name}/index.md`];
  const file = [...candidates(tree), ...candidates(english)].find(existsSync);
  assert.ok(file, `${page} has no file in ${tree}`);
  return new Set([...readFileSync(file, "utf8").matchAll(/^#{2,6} .*\{#([^}]+)\}/gm)].map((match) => match[1]));
}

describe("movedSectionUrl", () => {
  const map = { "docs/old": { whole: "docs/new", part: "docs/new#part-now" } };
  const url = (pathname, hash, search) => movedSectionUrl({ pathname, hash, search }, map);

  it("sends an old section link to the page the section is on now", () => {
    assert.equal(url("/docs/old", "#part"), "/docs/new#part-now");
    assert.equal(url("/docs/old/", "#part", "?q=1"), "/docs/new?q=1#part-now");
    assert.equal(url("/docs/old", "#whole"), "/docs/new");
  });

  it("stays in the language of the link", () => {
    assert.equal(url("/de/docs/old", "#part"), "/de/docs/new#part-now");
    assert.equal(url("/fr/docs/old", "#part"), "/fr/docs/new#part-now");
  });

  it("leaves every other address alone", () => {
    assert.equal(url("/docs/old", ""), null);
    assert.equal(url("/docs/old", "#still-here"), null);
    assert.equal(url("/docs/other", "#part"), null);
    assert.equal(url("/docs/old", "#constructor"), null);
  });
});

for (const [locale, tree] of Object.entries(trees)) {
  describe(`moved sections, ${locale}`, () => {
    for (const [page, targets] of Object.entries(moved)) {
      it(page, () => {
        const here = headingIds(tree, page);
        for (const [id, target] of Object.entries(targets)) {
          const [path, section] = target.split("#");
          assert.ok(!here.has(id), `${page}#${id} is still on its page`);
          assert.ok(headingIds(tree, path) && (!section || headingIds(tree, path).has(section)), `${target} does not exist`);
          assert.equal(moved[path]?.[section ?? ""], undefined, `${target} moved again`);
        }
      });
    }
  });
}
