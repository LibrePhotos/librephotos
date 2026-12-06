#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getBabelOptions, getCustomBabelConfigFilePath, extractAllSourceCodeFileTranslations } from "@docusaurus/babel";
import { globTranslatableSourceFiles } from "@docusaurus/utils";
import { ROADMAP } from "../src/data/roadmap.ts";
import {
  compareMarkdown,
  compareMessages,
  compareRoadmapText,
  compareThemeFile,
  compareTsx,
  headingsWithoutId,
} from "./lib/translation-check.mjs";

const DOCS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const I18N_DIR = path.join(DOCS_DIR, "i18n");
const DOCS_PLUGIN = "docusaurus-plugin-content-docs/current";
const DEFAULT_LOCALE = "en";
const ENGLISH_ONLY = "development/";

const USAGE = `Usage: node scripts/check-translation.mjs [--locale <locale>] [file ...]

Compares translated files with their English source: heading ids, links, images, code,
components and their props, admonitions, front matter keys, placeholders and em dashes.
Without files it checks every translated file of every locale (or of --locale), and that
every heading of the English user docs (all but ${ENGLISH_ONLY}) has an explicit {#id}.
Files can be i18n/<locale>/${DOCS_PLUGIN}/**/*.md(x), i18n/<locale>/**/*.json,
src/content/use-cases/<locale>/*.tsx and src/content/roadmap/<locale>.json.`;

const ENGLISH_DOCS = path.join(DOCS_DIR, "docs");

const rel = (file) => path.relative(DOCS_DIR, file).split(path.sep).join("/");

function walk(dir, test) {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? walk(path.join(dir, entry.name), test)
        : test(entry.name)
          ? [path.join(dir, entry.name)]
          : [],
    );
}

function locales() {
  return fs
    .readdirSync(I18N_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== DEFAULT_LOCALE)
    .map((entry) => entry.name);
}

function filesOf(locale) {
  const localeDir = path.join(I18N_DIR, locale);
  const roadmap = path.join(DOCS_DIR, "src", "content", "roadmap", `${locale}.json`);
  return [
    ...walk(localeDir, (name) => /\.(mdx?|json)$/.test(name)),
    ...walk(path.join(DOCS_DIR, "src", "content", "use-cases", locale), (name) => name.endsWith(".tsx")),
    ...(fs.existsSync(roadmap) ? [roadmap] : []),
  ];
}

let defaultMessages;

async function siteMessages() {
  if (!defaultMessages) {
    const babelOptions = getBabelOptions({
      isServer: true,
      babelOptions: await getCustomBabelConfigFilePath(DOCS_DIR),
    });
    const files = await globTranslatableSourceFiles([path.join(DOCS_DIR, "src")]);
    const extracted = await extractAllSourceCodeFileTranslations(files, babelOptions);
    defaultMessages = Object.fromEntries(
      extracted.flatMap((file) => Object.entries(file.translations).map(([id, entry]) => [id, entry.message])),
    );
  }
  return defaultMessages;
}

function usedBy(page, needle) {
  return fs.readFileSync(path.join(DOCS_DIR, page), "utf8").includes(needle)
    ? []
    : [`not used yet: import it in ${page} and add it to useLocalized(...)`];
}

async function checkFile(file) {
  const name = rel(file);
  const read = (f) => fs.readFileSync(f, "utf8");
  const doc = new RegExp(`^i18n/([^/]+)/${DOCS_PLUGIN}/(.+\\.mdx?)$`).exec(name);
  if (doc) {
    if (doc[2].startsWith(ENGLISH_ONLY)) {
      return [`${ENGLISH_ONLY} stays English, remove this file`];
    }
    const source = path.join(DOCS_DIR, "docs", doc[2]);
    if (!fs.existsSync(source)) {
      return [`no English page docs/${doc[2]}, remove this file or fix its name`];
    }
    return compareMarkdown(read(source), read(file));
  }
  if (/^i18n\/[^/]+\/code\.json$/.test(name)) {
    return compareMessages(await siteMessages(), JSON.parse(read(file)));
  }
  if (/^i18n\/[^/]+\/.+\.json$/.test(name)) {
    return compareThemeFile(name, JSON.parse(read(file)));
  }
  const useCase = /^src\/content\/use-cases\/([^/]+)\/([\w-]+)\.tsx$/.exec(name);
  if (useCase) {
    const source = path.join(DOCS_DIR, "src", "content", "use-cases", DEFAULT_LOCALE, `${useCase[2]}.tsx`);
    if (!fs.existsSync(source)) {
      return [`no English file ${rel(source)}`];
    }
    return [
      ...compareTsx(read(source), read(file)),
      ...usedBy(`src/pages/use-cases/${useCase[2]}.tsx`, `@site/src/content/use-cases/${useCase[1]}/${useCase[2]}"`),
    ];
  }
  const roadmap = /^src\/content\/roadmap\/([^/]+)\.json$/.exec(name);
  if (roadmap) {
    return [
      ...compareRoadmapText(
        ROADMAP.map((item) => item.id),
        JSON.parse(read(file)),
      ),
      ...usedBy("src/pages/roadmap.tsx", `@site/src/content/roadmap/${roadmap[1]}.json"`),
    ];
  }
  return [`not a translated file this script knows (see --help)`];
}

async function main(argv) {
  if (argv.includes("--help")) {
    console.log(USAGE);
    return 0;
  }
  const flag = argv.indexOf("--locale");
  const only = flag === -1 ? undefined : argv[flag + 1];
  const named = argv.filter((arg, i) => !arg.startsWith("--") && (flag === -1 || i !== flag + 1));
  const files = named.length ? named.map((f) => path.resolve(f)) : (only ? [only] : locales()).flatMap(filesOf);
  let failed = 0;
  const english = named.length
    ? []
    : walk(ENGLISH_DOCS, (name) => /\.mdx?$/.test(name)).filter(
        (file) => !rel(file).startsWith(`docs/${ENGLISH_ONLY}`),
      );
  for (const file of english) {
    const problems = headingsWithoutId(fs.readFileSync(file, "utf8"));
    if (problems.length) {
      failed++;
      console.error(`${rel(file)}: ${problems.length} problem(s)\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    }
  }
  for (const file of files) {
    if (!fs.existsSync(file)) {
      console.error(`${rel(file)}: no such file`);
      failed++;
      continue;
    }
    const problems = await checkFile(file);
    if (problems.length) {
      failed++;
      console.error(`${rel(file)}: ${problems.length} problem(s)\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    }
  }
  if (failed) {
    console.error(`Translations: ${failed} of ${files.length + english.length} file(s) need changes`);
    return 1;
  }
  console.log(`Translations: ${files.length} translated and ${english.length} English file(s) OK`);
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
