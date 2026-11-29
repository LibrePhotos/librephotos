#!/usr/bin/env node
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, posix, relative, sep, win32 } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { deadGlobs, readStatefulPaths } from "./conventions/verification-rule.mjs";

export const EVERYSTATE_VERSION = "0.4.1";

export const VERIFICATION_DIR = "verification";
export const EXPECTATIONS_FILE = "verification/expectations.json";
const TIMEOUT_MS = 10 * 60 * 1000;

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const USAGE = `Usage: node scripts/check-verification.mjs [--only <prefix>] [--jobs <n>]

Model-checks every spec configuration listed in ${EXPECTATIONS_FILE} with everystate
${EVERYSTATE_VERSION} and fails when a result differs from its expectation, when a .cfg under
${VERIFICATION_DIR}/ has no entry, or when a glob in verification/stateful-paths.json matches no file.
EVERYSTATE=<path to the binary> runs a local everystate instead of npx everystate@${EVERYSTATE_VERSION}.
--only runs the entries whose config starts with <prefix> (for example jobs/ or jobs/QueueLease).`;

export const isPrivate = (path) => path.split("/").includes("private");

export function listConfigs(root) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const rel = relative(root, path).split(sep).join("/");
      if (isPrivate(rel)) continue;
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".cfg")) found.push(rel);
    }
  };
  walk(root);
  return found.sort();
}

const UNNAMED_STATUSES = new Set(["deadlock", "liveness"]);

function isUnnamed(expect) {
  return UNNAMED_STATUSES.has(expect?.status) && expect?.name === undefined;
}

function describeExpect(expect) {
  if (expect === "ok") return "ok";
  return isUnnamed(expect) ? expect.status : `${expect?.status} ${expect?.name}`;
}

export function entryProblems(checks, root) {
  const problems = [];
  const configs = new Set();
  for (const [index, check] of checks.entries()) {
    const label = check.config ?? `entry ${index}`;
    if (typeof check.spec !== "string" || !check.spec.endsWith(".tla")) problems.push(`${label}: spec must be a .tla path`);
    if (typeof check.config !== "string" || !check.config.endsWith(".cfg")) problems.push(`${label}: config must be a .cfg path`);
    if (configs.has(check.config)) problems.push(`${label}: listed twice`);
    configs.add(check.config);
    for (const key of ["spec", "config"]) {
      if (typeof check[key] !== "string") continue;
      if (isPrivate(check[key])) problems.push(`${label}: ${key} is under a private/ folder, which is never committed`);
      else if (root && !existsSync(join(root, check[key]))) problems.push(`${label}: ${check[key]} does not exist`);
    }
    if (check.expect === "ok") {
      if (check.bug || check.mutation) problems.push(`${label}: an ok entry has no bug or mutation`);
      continue;
    }
    if (typeof check.expect?.status !== "string" || (!isUnnamed(check.expect) && typeof check.expect?.name !== "string")) {
      problems.push(`${label}: expect is "ok", { status, name } as everystate -json reports them, or { status: "deadlock" } or { status: "liveness" }`);
    }
    const bug = Boolean(check.bug) && typeof check.bug.description === "string" && (check.bug.finding === null || Number.isInteger(check.bug.finding));
    const mutation = typeof check.mutation === "string";
    if (bug === mutation) problems.push(`${label}: an expected violation is either a bug { finding, description } or a mutation "<description>"`);
  }
  return problems;
}

export function unlistedConfigs(configs, checks) {
  const listed = new Set(checks.map((check) => check.config));
  return configs.filter((config) => !listed.has(config));
}

export function parseResult(stdout) {
  const last = stdout.trim().split("\n").at(-1) ?? "";
  try {
    const result = JSON.parse(last);
    return typeof result?.status === "string" ? result : null;
  } catch {
    return null;
  }
}

export function matches(expect, result) {
  if (expect === "ok") return result.status === "ok";
  if (result.status !== expect.status) return false;
  return isUnnamed(expect) || result.name === expect.name;
}

export function everystateCommand(env = process.env, platform = process.platform, node = process.execPath) {
  if (env.EVERYSTATE) return { command: env.EVERYSTATE, prefix: [], shell: false, env };
  const paths = platform === "win32" ? win32 : posix;
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  return {
    command: "npx",
    prefix: ["--yes", `everystate@${EVERYSTATE_VERSION}`],
    shell: platform === "win32",
    env: { ...env, [pathKey]: [paths.dirname(node), env[pathKey]].filter(Boolean).join(paths.delimiter) },
  };
}

function runOne(tool, root, check) {
  const cwd = join(root, dirname(check.spec));
  const args = [...tool.prefix, "-json", "-config", relative(cwd, join(root, check.config)), relative(cwd, join(root, check.spec))];
  return new Promise((resolve) => {
    const child = spawn(tool.command, args, { cwd, env: tool.env, shell: tool.shell, timeout: TIMEOUT_MS });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => resolve({ check, error: error.message }));
    child.on("close", (code, signal) => {
      const result = parseResult(stdout);
      if (result) resolve({ check, result });
      else resolve({ check, error: `no JSON result (exit ${code ?? signal}): ${(stderr || stdout).trim().split("\n").slice(-3).join(" | ")}` });
    });
  });
}

async function runAll(tool, root, checks, jobs) {
  const outcomes = new Array(checks.length);
  let next = 0;
  const lane = async () => {
    while (next < checks.length) {
      const index = next++;
      outcomes[index] = await runOne(tool, root, checks[index]);
      const { check, result, error } = outcomes[index];
      const ok = result && matches(check.expect, result);
      console.log(`${ok ? "pass" : "FAIL"}  ${check.config}  expected ${describeExpect(check.expect)}, got ${error ?? describeExpect(result.status === "ok" ? "ok" : result)}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, checks.length) }, lane));
  return outcomes;
}

function gitFiles(root) {
  return execFileSync("git", ["-c", "core.quotePath=false", "ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
}

async function main() {
  const { values } = parseArgs({
    options: {
      only: { type: "string" },
      jobs: { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  const verificationRoot = join(repoRoot, VERIFICATION_DIR);
  const { checks } = JSON.parse(readFileSync(join(repoRoot, EXPECTATIONS_FILE), "utf8"));
  const absolute = checks.map((check) => ({ ...check, spec: `${VERIFICATION_DIR}/${check.spec}`, config: `${VERIFICATION_DIR}/${check.config}` }));
  const problems = entryProblems(checks, verificationRoot);
  for (const config of unlistedConfigs(listConfigs(verificationRoot), checks)) problems.push(`${config}: no entry in ${EXPECTATIONS_FILE}`);
  for (const glob of deadGlobs(readStatefulPaths(repoRoot), gitFiles(repoRoot), (path) => readFileSync(join(repoRoot, path), "utf8"))) problems.push(`verification/stateful-paths.json: "${glob}" matches no file`);
  for (const problem of problems) console.log(problem);
  const selected = absolute.filter((check) => !values.only || check.config.startsWith(`${VERIFICATION_DIR}/${values.only}`));
  const jobs = Number(values.jobs ?? Math.max(1, Math.min(4, availableParallelism())));
  const outcomes = await runAll(everystateCommand(), repoRoot, selected, jobs);
  const failed = outcomes.filter(({ check, result }) => !result || !matches(check.expect, result));
  console.log(`verification: ${selected.length - failed.length} of ${selected.length} configurations as expected, ${problems.length} problem(s) in the expectations`);
  if (failed.length > 0 || problems.length > 0) {
    console.log(
      "AGENTS.md: a change to stateful code is modelled under verification/<area>/ and its result recorded in verification/expectations.json. A fix flips its bug entry to \"ok\"; never weaken a model to change a result.",
    );
    return 1;
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then(
    (code) => (process.exitCode = code),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 2;
    },
  );
}
