#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const USAGE = `Usage: node scripts/check-changed.mjs [--base <rev>] [--list] [--full]

Runs the checks CI runs for every area the working tree changes against --base
(default origin/dev): CI is path-filtered, so a PR only runs the pipelines of the
areas it touches. By default it runs the backend's infra tests plus the changed test
modules, the web tests related to the changed files, only the mobile typecheck when
just a shared package changed, and no docs build; --full runs what CI runs instead.
--list prints the commands without running them. PYTHON names the backend's Python
(default python).`;

const python = process.env.PYTHON ?? "python";

const BACKEND_STATIC = [
  ["ruff", "check", "."],
  ["ruff", "format", "--check", "."],
  [python, "scripts/ruff_baseline.py"],
  [python, "scripts/typecheck.py"],
  ["lint-imports"],
  [python, "scripts/check_dead_code.py"],
  [python, "scripts/openapi_schema.py", "--check"],
];

const WEB_STATIC = [
  ["bun", "run", "lint:error"],
  ["bun", "run", "format:check"],
  ["bun", "run", "typecheck"],
  ["bun", "run", "knip"],
];

const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const WEB_PATHS = ["apps/frontend/", "packages/api-client/", "packages/photo-editor/"];
const inWeb = (path) => WEB_PATHS.some((prefix) => path.startsWith(prefix));

const AFFECTED_TESTS = ["bun", "test", "--parallel", "--pass-with-no-tests"];

function webTests(paths, full, base) {
  if (full) return [["bun", "run", "test"]];
  const sources = paths.filter((path) => SOURCE.test(path) && inWeb(path));
  if (!sources.length) return [];
  const apiClient = sources.some((path) => path.startsWith("packages/api-client/"));
  return [
    [...AFFECTED_TESTS, `--changed=${base}`, "./", "../../packages/photo-editor/src"],
    ...(apiClient ? [[...AFFECTED_TESTS, "--environment=node", `--changed=${base}`, "../../packages/api-client/src"]] : []),
  ];
}

const SHARED_WHATS_NEW = "apps/frontend/src/components/whatsnew/";
const touches = (paths, prefix) => paths.some((path) => path.startsWith(prefix));

const workspace = (name, ...scripts) => scripts.map((script) => ["npm", "run", script, "--workspace", name]);

export const AREAS = [
  { name: "backend", match: (path) => path.startsWith("apps/backend/"), cwd: "apps/backend", commands: BACKEND_STATIC, tests: true },
  {
    name: "web",
    match: inWeb,
    cwd: "apps/frontend",
    commands: (paths, full, base) => [...WEB_STATIC, ...webTests(paths, full, base)],
  },
  {
    name: "api-client",
    match: (path) => path.startsWith("packages/api-client/"),
    cwd: ".",
    commands: [...workspace("packages/api-client", "typecheck", "lint", "test"), ["node", "scripts/check-shared-deps.mjs"]],
  },
  {
    name: "mobile",
    match: (path) =>
      path.startsWith("apps/mobile/") ||
      path.startsWith(SHARED_WHATS_NEW) ||
      path.startsWith("packages/api-client/") ||
      path.startsWith("packages/local-db/"),
    cwd: ".",
    commands: (paths, full) =>
      workspace("apps/mobile", full || touches(paths, "apps/mobile/") || touches(paths, SHARED_WHATS_NEW) ? "check" : "typecheck"),
  },
  { name: "local-db", match: (path) => path.startsWith("packages/local-db/"), cwd: ".", commands: workspace("packages/local-db", "typecheck", "lint", "test", "db:check") },
  {
    name: "docs",
    match: (path) => path.startsWith("apps/docs/"),
    cwd: "apps/docs",
    commands: (paths, full) => [["node", "scripts/check-translation.mjs"], ...(full ? [["bun", "run", "build"]] : [])],
  },
  { name: "verification", match: (path) => path.startsWith("verification/"), cwd: ".", commands: [["node", "scripts/check-verification.mjs"]] },
  { name: "scripts", match: (path) => path.startsWith("scripts/"), cwd: ".", commands: [["node", "--test", "scripts/*.test.mjs"]] },
];

export function backendTestModules(paths) {
  return paths
    .filter((path) => /^apps\/backend\/(api\/tests|nextcloud)\/.*\/?test[^/]*\.py$/.test(path))
    .map((path) => path.replace(/^apps\/backend\//, "").replace(/\.py$/, "").replaceAll("/", "."));
}

export function plan(paths, { base, full = false }) {
  const steps = [];
  for (const area of AREAS) {
    if (!paths.some(area.match)) continue;
    const commands = typeof area.commands === "function" ? area.commands(paths, full, base) : area.commands;
    for (const command of commands) steps.push({ area: area.name, cwd: area.cwd, command });
    if (area.tests) {
      const modules = full ? ["api.tests", "nextcloud"] : ["api.tests.infra", ...backendTestModules(paths).filter((module) => !module.startsWith("api.tests.infra."))];
      steps.push({ area: area.name, cwd: area.cwd, command: [python, "manage.py", "test", ...new Set(modules)], django: true });
    }
  }
  steps.push({ area: "conventions", cwd: ".", command: ["node", "scripts/check-conventions.mjs", "--base", base] });
  return steps;
}

function changedPaths(base) {
  const git = (...args) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).split("\n").filter(Boolean);
  return [...new Set([...git("diff", "--name-only", base), ...git("ls-files", "--others", "--exclude-standard")])];
}

function djangoEnv() {
  const env = { ...process.env };
  delete env.PHOTOS;
  if (env.DJANGO_SETTINGS_MODULE) return env;
  const data = mkdtempSync(join(tmpdir(), "librephotos-test-"));
  return { ...env, DJANGO_SETTINGS_MODULE: "librephotos.settings.test_sqlite", BASE_DATA: data, BASE_LOGS: join(data, "logs"), SECRET_KEY: "check-changed" };
}

function main() {
  const { values } = parseArgs({
    options: { base: { type: "string", default: "origin/dev" }, list: { type: "boolean" }, full: { type: "boolean" }, help: { type: "boolean" } },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  const steps = plan(changedPaths(values.base), { base: values.base, full: values.full });
  const failed = [];
  for (const step of steps) {
    const shown = `[${step.area}] (${step.cwd}) ${step.command.join(" ")}`;
    console.log(shown);
    if (values.list) continue;
    const started = Date.now();
    const result = spawnSync(step.command[0], step.command.slice(1), {
      cwd: join(repoRoot, step.cwd),
      stdio: "inherit",
      shell: process.platform === "win32",
      env: step.django ? djangoEnv() : process.env,
    });
    console.log(`[${step.area}] ${result.status === 0 ? "passed" : "FAILED"} in ${Math.round((Date.now() - started) / 1000)} s`);
    if (result.status !== 0) failed.push(shown);
  }
  if (values.list) return 0;
  console.log(failed.length ? `\n${failed.length} check(s) failed:\n${failed.join("\n")}` : `\nAll ${steps.length} check(s) passed.`);
  if (!values.full) console.log("CI also runs the whole web and backend suites, the mobile tests and the docs build; --full runs them here.");
  return failed.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();
