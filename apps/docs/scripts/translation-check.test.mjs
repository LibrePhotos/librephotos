import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compareMarkdown,
  compareMessages,
  compareRoadmapText,
  compareThemeFile,
  compareTsx,
  headingsWithoutId,
} from "./lib/translation-check.mjs";

const DASH = String.fromCharCode(0x2014);

const SOURCE = `---
title: "Photos"
description: "All about photos."
sidebar_position: 3
---

# Photos

<Screenshot id="timeline" alt="The timeline" />

## Where are my photos? {#photo-folder}

<Since version="1.8.0" /> Open **Settings** and see [the guide](../user-guide/first-steps.md#photo-folder).

![A dialog](/img/guide/dialog.webp)

:::tip Good to know
Run \`docker compose up -d\` in the folder.
:::

\`\`\`bash
docker compose pull
\`\`\`
`;

const GOOD = `---
title: "Fotos"
description: "Alles über Fotos."
sidebar_position: 3
---

# Fotos

<Screenshot id="timeline" alt="Die Zeitleiste" />

## Wo sind meine Fotos? {#photo-folder}

<Since version="1.8.0" /> Öffne **Einstellungen** und lies [die Anleitung](../user-guide/first-steps.md#photo-folder).

![Ein Dialog](/img/guide/dialog.webp)

:::tip Gut zu wissen
Führe \`docker compose up -d\` im Ordner aus.
:::

\`\`\`bash
docker compose pull
\`\`\`
`;

const broken = (from, to) => {
  assert.ok(GOOD.includes(from), from);
  return compareMarkdown(SOURCE, GOOD.replace(from, to));
};

describe("compareMarkdown", () => {
  it("accepts a translation that changes only the words", () => {
    assert.deepEqual(compareMarkdown(SOURCE, GOOD), []);
  });

  it("fails on a missing, changed or extra heading id", () => {
    assert.match(broken(" {#photo-folder}", "").join("\n"), /heading 2 differs/);
    assert.match(broken("{#photo-folder}", "{#fotoordner}").join("\n"), /heading 2 differs/);
    assert.match(broken("# Fotos\n", "# Fotos {#fotos}\n").join("\n"), /heading 1 differs/);
  });

  it("fails on a changed link target or image path", () => {
    assert.match(broken("first-steps.md#photo-folder", "first-steps.md#fotoordner").join("\n"), /link target/);
    assert.match(broken("/img/guide/dialog.webp", "/img/guide/dialog.png").join("\n"), /image/);
  });

  it("fails on changed code", () => {
    assert.match(broken("docker compose pull", "docker compose pull --quiet").join("\n"), /code block 1 differs/);
    assert.match(broken("`docker compose up -d`", "`docker compose up`").join("\n"), /inline code/);
  });

  it("fails on a changed admonition type", () => {
    assert.match(broken(":::tip Gut", ":::note Gut").join("\n"), /admonition 1 differs/);
  });

  it("fails on a changed component or prop, but lets alt text change", () => {
    assert.match(broken('version="1.8.0"', 'version="1.7.0"').join("\n"), /component or tag/);
    assert.match(broken('id="timeline"', 'id="zeitleiste"').join("\n"), /component or tag/);
    assert.match(broken('<Since version="1.8.0" /> ', "").join("\n"), /component or tag missing/);
    assert.deepEqual(broken('alt="Die Zeitleiste"', 'alt="Die Zeitleiste mit Fotos"'), []);
  });

  it("fails on changed front matter except title, description and sidebar_label", () => {
    assert.match(broken("sidebar_position: 3", "sidebar_position: 4").join("\n"), /sidebar_position changed/);
    assert.match(broken("sidebar_position: 3", "sidebar_position: 3\nslug: /fotos").join("\n"), /key added: slug/);
    assert.deepEqual(broken('title: "Fotos"', 'title: "Fotos"\nsidebar_label: "Fotos"').length, 1);
  });

  it("fails on an em dash, also in the title and description", () => {
    assert.match(broken("Öffne **Einstellungen**", `Öffne ${DASH} **Einstellungen**`).join("\n"), /em dash on line/);
    assert.match(
      broken('title: "Fotos"', `title: "Fotos ${DASH} alle"`).join("\n"),
      /em dash in the front matter title/,
    );
    assert.match(
      broken('description: "Alles über Fotos."', `description: "Alles ${DASH} Fotos."`).join("\n"),
      /em dash in the front matter description/,
    );
  });

  it("fails on a changed bare web address", () => {
    const source = `${SOURCE}\nSee https://example.com/a for more.\n`;
    assert.deepEqual(compareMarkdown(source, `${GOOD}\nSiehe https://example.com/a für mehr.\n`), []);
    assert.match(
      compareMarkdown(source, `${GOOD}\nSiehe https://example.com/b für mehr.\n`).join("\n"),
      /web address missing or changed: https:\/\/example.com\/a/,
    );
  });

  it("compares props with nested braces", () => {
    const source = `${SOURCE}\n<div style={{ display: "flex" }}>Text</div>\n`;
    assert.deepEqual(compareMarkdown(source, `${GOOD}\n<div style={{ display: "flex" }}>Text</div>\n`), []);
    assert.match(
      compareMarkdown(source, `${GOOD}\n<div style={{ display: "grid" }}>Text</div>\n`).join("\n"),
      /component or tag/,
    );
  });
});

describe("compareMessages", () => {
  const defaults = { "home.note": "For Windows with {docker}.", "home.title": "Start here" };

  it("accepts translated messages with the same placeholders", () => {
    assert.deepEqual(
      compareMessages(defaults, {
        "home.note": { message: "Für Windows mit {docker}." },
        "theme.admonition.tip": { message: "Tipp" },
      }),
      [],
    );
  });

  it("fails on a lost or renamed placeholder, an unknown id and an em dash", () => {
    const problems = compareMessages(defaults, {
      "home.note": { message: "Für Windows mit {Docker}." },
      "home.gone": { message: "Weg" },
      "home.title": { message: `Hier ${DASH} anfangen` },
    }).join("\n");
    assert.match(problems, /home.note: placeholders \{docker\} expected/);
    assert.match(problems, /home.gone: no such id/);
    assert.match(problems, /home.title: em dash/);
  });

  it("wants the footer copyright left out", () => {
    assert.match(compareThemeFile("footer.json", { copyright: { message: "© 2026" } }).join("\n"), /copyright/);
  });
});

const TSX = `import React from "react";
import Link from "@docusaurus/Link";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

const USE_CASE: UseCase = {
  slug: "families",
  title: "One place for the photos of the household.",
  lead: (
    <>
      Every person gets an <strong>account</strong>, see{" "}
      <Link to="/docs/user-guide/sharing#albums">Sharing</Link>.
    </>
  ),
  links: [{ label: "Sharing", to: "/docs/user-guide/sharing" }],
};

export default USE_CASE;
`;

const TSX_DE = `import React from "react";
import Link from "@docusaurus/Link";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

const USE_CASE: UseCase = {
  slug: "families",
  title: "Ein Ort für die Fotos des Haushalts.",
  lead: (
    <>
      Jede Person bekommt ein <strong>Konto</strong>, siehe <Link to="/docs/user-guide/sharing#albums">Teilen</Link>.
    </>
  ),
  links: [{ label: "Teilen", to: "/docs/user-guide/sharing" }],
};

export default USE_CASE;
`;

describe("compareTsx", () => {
  it("accepts a translation that changes only text", () => {
    assert.deepEqual(compareTsx(TSX, TSX_DE), []);
  });

  it("accepts an alt text that only the translation sets", () => {
    const source = 'const A = { slug: "a", hero: { kind: "app", id: "x" } };';
    const translation = 'const A = { slug: "a", hero: { kind: "app", id: "x", alt: "Ein Foto" } };';
    assert.deepEqual(compareTsx(source, translation), []);
    assert.match(compareTsx(source, translation.replace('id: "x"', 'id: "y"')).join(" "), /code differs/);
  });

  it("fails on a changed link, slug or element", () => {
    assert.match(compareTsx(TSX, TSX_DE.replace("sharing#albums", "sharing#alben")).join("\n"), /code differs/);
    assert.match(compareTsx(TSX, TSX_DE.replace('slug: "families"', 'slug: "familien"')).join("\n"), /code differs/);
    assert.match(compareTsx(TSX, TSX_DE.replace("<strong>Konto</strong>", "Konto")).join("\n"), /code differs/);
  });

  it("fails on code that does not parse and on an em dash", () => {
    assert.match(compareTsx(TSX, TSX_DE.replace("</strong>", "</strng>")).join("\n"), /does not parse|code differs/);
    assert.match(compareTsx(TSX, TSX_DE.replace("Ein Ort", `Ein Ort ${DASH}`)).join("\n"), /em dash on line 7/);
  });
});

describe("headingsWithoutId", () => {
  it("wants an explicit id on every heading below the title, outside code", () => {
    assert.deepEqual(headingsWithoutId(SOURCE), []);
    const problems = headingsWithoutId(`${SOURCE}\n## A new part\n\n\`\`\`md\n## Not a heading\n\`\`\`\n`);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /line 25: heading "A new part" needs an explicit \{#id\}/);
  });
});

describe("compareRoadmapText", () => {
  it("accepts known ids with a title and a body", () => {
    assert.deepEqual(compareRoadmapText(["a"], { a: { title: "T", body: "B" } }), []);
  });

  it("fails on an unknown id, a missing field and an em dash", () => {
    const problems = compareRoadmapText(["a", "b"], {
      x: { title: "T", body: "B" },
      a: { title: "T" },
      b: { title: `T ${DASH}`, body: "B" },
    }).join("\n");
    assert.match(problems, /x: no roadmap item/);
    assert.match(problems, /a: needs exactly/);
    assert.match(problems, /b: em dash/);
  });
});
