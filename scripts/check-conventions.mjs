#!/usr/bin/env node
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { commentViolations } from "./conventions/comments.mjs";
import { collectChanges } from "./conventions/diff.mjs";
import { docsViolation } from "./conventions/docs-rule.mjs";
import { INTERFACE_FONT_CSS, fontViolations } from "./conventions/font-rule.mjs";
import { localeCommits, localeViolation, uncommittedLocales } from "./conventions/locale-rule.mjs";
import { STATEFUL_PATHS_FILE, readStatefulPaths, verificationViolation } from "./conventions/verification-rule.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const USAGE = `Usage: node scripts/check-conventions.mjs [--base <rev>] [--head <rev>] [--only comments|docs|verification|locales|fonts] [--json]

Checks the change between the merge base of <rev> (default origin/dev) and the
working tree (or --head) against the repository rules: no comments on added lines,
a docs change with every app or package source change, and a verification/ change
with every change to stateful code (${STATEFUL_PATHS_FILE}), no edit to a
translated locale outside Weblate, and no second list of system fonts.`;

const COMMENTS_HINT =
  "New or changed code carries no comments. Say it with names, types and tests; put the why in the commit message, the PR or the docs.";

const DOCS_HINT = [
  "Every change to an app or package is reflected in apps/docs/docs or apps/docs/blog in the same PR.",
  "What users see goes in apps/docs/docs/user-guide/, deploy, settings and env vars in apps/docs/docs/installation/,",
  "internal changes in apps/docs/docs/development/. Tests, workflows, lockfiles, translations and",
  "version-only dependency bumps are exempt.",
].join("\n");

const VERIFICATION_HINT = [
  "Every change to stateful code (listed in verification/stateful-paths.json) is formally verified with TLA+.",
  "Model the steps it changes under verification/<area>/, run node scripts/check-verification.mjs and record the",
  "result in verification/expectations.json in the same PR. Tests, workflows, lockfiles, translations and",
  "version-only dependency bumps are exempt. See apps/docs/docs/development/contribution/formal-verification.md.",
].join("\n");

const LOCALES_HINT = [
  "Weblate owns every language of the web app but English: add or change strings in apps/frontend/src/locales/en only.",
  "A maintainer's deliberate edit of another language carries a `Locale-edit: <reason>` trailer in its commit message.",
].join("\n");

const FONTS_HINT = [
  "The interface font has one definition: use var(--lp-font-family), or font-family: inherit.",
  `It comes from ${INTERFACE_FONT_CSS}, which also brings Inter for Linux: without it a list of system fonts`,
  "ends at Nimbus Sans there.",
].join("\n");

function annotate(path, line, message) {
  if (process.env.GITHUB_ACTIONS === "true") console.log(`::error file=${path},line=${line}::${message}`);
}

function reportComments({ violations, errors }) {
  for (const error of errors) console.log(`${error.path}: could not read: ${error.message}`);
  if (violations.length === 0 && errors.length === 0) {
    console.log("comments: no comments on added lines");
    return true;
  }
  if (violations.length > 0) {
    console.log(`comments: ${violations.length} added line(s) carry a comment:`);
    for (const violation of violations) {
      console.log(`  ${violation.path}:${violation.line}  [${violation.kind}]  ${violation.text.slice(0, 120)}`);
    }
    for (const violation of violations.slice(0, 50)) annotate(violation.path, violation.line, `${violation.kind} on an added line`);
    console.log(COMMENTS_HINT);
  }
  return false;
}

function reportDocs(violation) {
  if (!violation) {
    console.log("docs: every source change comes with a docs change, or none is needed");
    return true;
  }
  console.log(`docs: ${violation.sources.length} source file(s) changed without a change under apps/docs/docs or apps/docs/blog:`);
  for (const path of violation.sources.slice(0, 40)) console.log(`  ${path}`);
  if (violation.sources.length > 40) console.log(`  ... and ${violation.sources.length - 40} more`);
  console.log(DOCS_HINT);
  return false;
}

function reportVerification(violation) {
  if (!violation) {
    console.log("verification: every stateful change comes with a verification/ change, or none is needed");
    return true;
  }
  console.log(`verification: ${violation.sources.length} stateful file(s) changed without a change under verification/:`);
  for (const path of violation.sources.slice(0, 40)) console.log(`  ${path}`);
  if (violation.sources.length > 40) console.log(`  ... and ${violation.sources.length - 40} more`);
  console.log(VERIFICATION_HINT);
  return false;
}

function reportLocales(violation) {
  if (!violation) {
    console.log("locales: no edit to a translated locale outside Weblate");
    return true;
  }
  console.log(`locales: ${violation.files.length} translated locale file(s) changed outside Weblate:`);
  for (const path of violation.files.slice(0, 20)) console.log(`  ${path}`);
  for (const commit of violation.commits) console.log(`  in commit ${commit}`);
  for (const path of violation.uncommitted) console.log(`  uncommitted: ${path}`);
  console.log(LOCALES_HINT);
  return false;
}

function reportFonts(violations) {
  if (violations.length === 0) {
    console.log("fonts: no second list of system fonts");
    return true;
  }
  console.log(`fonts: ${violations.length} added line(s) name system fonts:`);
  for (const violation of violations) {
    console.log(`  ${violation.path}:${violation.line}  ${violation.text.slice(0, 120)}`);
    annotate(violation.path, violation.line, "use var(--lp-font-family) instead of a list of system fonts");
  }
  console.log(FONTS_HINT);
  return false;
}

function main() {
  const { values } = parseArgs({
    options: {
      base: { type: "string", default: "origin/dev" },
      head: { type: "string" },
      only: { type: "string" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (values.only && !["comments", "docs", "verification", "locales", "fonts"].includes(values.only)) {
    console.error(USAGE);
    return 2;
  }
  const files = collectChanges({ cwd: repoRoot, base: values.base, head: values.head });
  const runs = (rule) => !values.only || values.only === rule;
  const comments = runs("comments") ? commentViolations(files.filter((file) => file.status !== "deleted")) : null;
  const docs = runs("docs") ? docsViolation(files) : undefined;
  const verification = runs("verification") ? verificationViolation(files, readStatefulPaths(repoRoot)) : undefined;
  const locales = runs("locales")
    ? localeViolation(files, localeCommits(repoRoot, values.base, values.head), { uncommitted: values.head ? [] : uncommittedLocales(repoRoot) })
    : undefined;
  const fonts = runs("fonts") ? fontViolations(files) : undefined;
  if (values.json) {
    console.log(JSON.stringify({ comments, docs: docs ?? null, verification: verification ?? null, locales: locales ?? null, fonts: fonts ?? null }, null, 2));
    return (comments && (comments.violations.length || comments.errors.length)) || docs || verification || locales || fonts?.length ? 1 : 0;
  }
  const commentsOk = comments ? reportComments(comments) : true;
  const docsOk = docs === undefined ? true : reportDocs(docs);
  const verificationOk = verification === undefined ? true : reportVerification(verification);
  const localesOk = locales === undefined ? true : reportLocales(locales);
  const fontsOk = fonts === undefined ? true : reportFonts(fonts);
  return commentsOk && docsOk && verificationOk && localesOk && fontsOk ? 0 : 1;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
}
