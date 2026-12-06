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
areas it touches. --list prints the commands without running them; --full runs the
whole backend suite instead of api.tests.infra plus the changed test modules.
PYTHON names the backend's Python (default python).`;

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

const WEB = [
  ["yarn", "lint:error"],
  ["yarn", "format:check"],
  ["yarn", "typecheck"],
  ["yarn", "knip"],
  ["yarn", "test"],
];

const workspace = (name, ...scripts) => scripts.map((script) => ["npm", "run", script, "--workspace", name]);

export const AREAS = [
  { name: "backend", match: (path) => path.startsWith("apps/backend/"), cwd: "apps/backend", commands: BACKEND_STATIC, tests: true },
  { name: "web", match: (path) => path.startsWith("apps/frontend/") || path.startsWith("packages/api-client/"), cwd: "apps/frontend", commands: WEB },
  {
    name: "api-client",
    match: (path) => path.startsWith("packages/api-client/"),
    cwd: ".",
    commands: [...workspace("packages/api-client", "typecheck", "lint", "test"), ["node", "scripts/check-shared-deps.mjs"]],
  },
  {
    name: "mobile",
    match: (path) => path.startsWith("apps/mobile/") || path.startsWith("packages/api-client/") || path.startsWith("packages/local-db/"),
    cwd: ".",
    commands: workspace("apps/mobile", "check"),
  },
  { name: "local-db", match: (path) => path.startsWith("packages/local-db/"), cwd: ".", commands: workspace("packages/local-db", "typecheck", "lint", "test", "db:check") },
  { name: "docs", match: (path) => path.startsWith("apps/docs/"), cwd: "apps/docs", commands: [["node", "scripts/check-translation.mjs"], ["yarn", "build"]] },
  { name: "verification", match: (path) => path.startsWith("verification/"), cwd: ".", commands: [["node", "scripts/check-verification.mjs"]] },
  { name: "scripts", match: (path) => path.startsWith("scripts/"), cwd: ".", commands: [["node", "--test", "scripts/"]] },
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
    for (const command of area.commands) steps.push({ area: area.name, cwd: area.cwd, command });
    if (area.tests) {
      const modules = full ? ["api.tests", "nextcloud"] : ["api.tests.infra", ...backendTestModules(paths)];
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
    const result = spawnSync(step.command[0], step.command.slice(1), {
      cwd: join(repoRoot, step.cwd),
      stdio: "inherit",
      shell: process.platform === "win32",
      env: step.django ? djangoEnv() : process.env,
    });
    if (result.status !== 0) failed.push(shown);
  }
  if (values.list) return 0;
  console.log(failed.length ? `\n${failed.length} check(s) failed:\n${failed.join("\n")}` : `\nAll ${steps.length} check(s) passed.`);
  return failed.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();
