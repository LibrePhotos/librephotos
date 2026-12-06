import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import links from "../src/remark/localized-doc-links.js";

const { localizedDocLink, localizedDocLinks } = links;

const LOCALIZED = "i18n/de/docusaurus-plugin-content-docs/current";
let siteDir;
let options;

function touch(file) {
  fs.mkdirSync(path.dirname(path.join(siteDir, file)), { recursive: true });
  fs.writeFileSync(path.join(siteDir, file), "# Page\n");
}

before(() => {
  siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "localized-links-"));
  options = { siteDir, docsDir: "docs", localizedDir: LOCALIZED };
  touch("docs/intro.md");
  touch("docs/installation/index.md");
  touch("docs/installation/upgrading.md");
  touch("docs/user-guide/sharing.md");
  touch(`${LOCALIZED}/intro.md`);
  touch(`${LOCALIZED}/installation/index.md`);
});

after(() => {
  fs.rmSync(siteDir, { recursive: true, force: true });
});

describe("localizedDocLink", () => {
  it("points a link at the translated page when there is one", () => {
    assert.equal(localizedDocLink("../intro.md#start", "installation", options), `@site/${LOCALIZED}/intro.md#start`);
    assert.equal(localizedDocLink("./index.md", "installation", options), `@site/${LOCALIZED}/installation/index.md`);
  });

  it("falls back to the English page", () => {
    assert.equal(localizedDocLink("upgrading.md", "installation", options), "@site/docs/installation/upgrading.md");
    assert.equal(
      localizedDocLink("user-guide/sharing.md?x=1", ".", options),
      "@site/docs/user-guide/sharing.md?x=1",
    );
  });

  it("leaves other links alone", () => {
    for (const url of [
      "https://example.com/a.md",
      "/docs/intro",
      "@site/docs/intro.md",
      "missing.md",
      "#anchor",
      "../img/a.png",
    ]) {
      assert.equal(localizedDocLink(url, "installation", options), null, url);
    }
  });
});

describe("localizedDocLinks", () => {
  it("rewrites links and definitions in a file under one of the content roots", () => {
    const tree = {
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "link", url: "../intro.md", children: [] }] },
        { type: "definition", url: "upgrading.md" },
      ],
    };
    localizedDocLinks(options)(tree, { path: path.join(siteDir, LOCALIZED, "installation", "index.md") });
    assert.equal(tree.children[0].children[0].url, `@site/${LOCALIZED}/intro.md`);
    assert.equal(tree.children[1].url, "@site/docs/installation/upgrading.md");
  });

  it("ignores files outside the docs", () => {
    const tree = { type: "root", children: [{ type: "link", url: "intro.md", children: [] }] };
    localizedDocLinks(options)(tree, { path: path.join(siteDir, "blog", "post.md") });
    assert.equal(tree.children[0].url, "intro.md");
  });
});
