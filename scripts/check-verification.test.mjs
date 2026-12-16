import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  EXPECTATIONS_FILE,
  TIMINGS_FILE,
  UNTIMED_SECONDS,
  bySeconds,
  entryProblems,
  everystateCommand,
  everystateFiles,
  isPrivate,
  listConfigs,
  matches,
  npmEnv,
  parseResult,
  parseShard,
  recordedTimings,
  shardOf,
  unlistedConfigs,
} from "./check-verification.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const ok = { spec: "a/A.tla", config: "a/A.cfg", expect: "ok" };
const violated = { status: "invariant", name: "OnePhoto" };

describe("results", () => {
  it("reads the JSON object on the last line of everystate -json", () => {
    assert.deepEqual(parseResult('progress\n{"status":"ok","distinct":3}\n'), { status: "ok", distinct: 3 });
    assert.equal(parseResult("Error: parse error\n"), null);
    assert.equal(parseResult('{"distinct":3}'), null);
  });

  it("matches ok, and a violation by status and property name", () => {
    assert.equal(matches("ok", { status: "ok" }), true);
    assert.equal(matches("ok", violated), false);
    assert.equal(matches(violated, { status: "invariant", name: "OnePhoto", trace: [] }), true);
    assert.equal(matches(violated, { status: "invariant", name: "TypeOK" }), false);
    assert.equal(matches(violated, { status: "liveness", name: "OnePhoto" }), false);
    assert.equal(matches(violated, { status: "ok" }), false);
  });

  it("matches a deadlock by its status alone, since everystate names no property for it", () => {
    assert.equal(matches({ status: "deadlock" }, { status: "deadlock", trace: [] }), true);
    assert.equal(matches({ status: "deadlock" }, { status: "ok" }), false);
    assert.equal(matches({ status: "deadlock" }, violated), false);
  });

  it("matches a liveness violation by status alone when the entry names no property", () => {
    const liveness = { status: "liveness" };
    assert.equal(matches(liveness, { status: "liveness" }), true);
    assert.equal(matches(liveness, { status: "liveness", name: "ChainEnds" }), true);
    assert.equal(matches(liveness, { status: "invariant", name: "ChainEnds" }), false);
    assert.equal(matches({ status: "liveness", name: "ChainEnds" }, { status: "liveness", name: "JobEnds" }), false);
    assert.equal(matches({ status: "invariant" }, { status: "invariant", name: "TypeOK" }), false);
    assert.deepEqual(entryProblems([{ spec: "a/A.tla", config: "a/ALive.cfg", expect: liveness, mutation: "no renewal check" }]), []);
    assert.equal(entryProblems([{ spec: "a/A.tla", config: "a/AInv.cfg", expect: { status: "invariant" }, mutation: "x" }]).length, 1);
  });
});

describe("expectations", () => {
  it("accepts ok entries, bugs and mutations", () => {
    const checks = [
      ok,
      { spec: "a/A.tla", config: "a/ABug.cfg", expect: violated, bug: { finding: 5, description: "two Photos" } },
      { spec: "a/A.tla", config: "a/ALead.cfg", expect: violated, bug: { finding: null, description: "a lead" } },
      { spec: "a/A.tla", config: "a/ABroken.cfg", expect: violated, mutation: "no lock" },
      { spec: "a/A.tla", config: "a/AStuck.cfg", expect: { status: "deadlock" }, mutation: "never released" },
    ];
    assert.deepEqual(entryProblems(checks), []);
  });

  it("rejects a violation that is neither a bug nor a mutation, or both, and an ok entry with either", () => {
    const problems = entryProblems([
      { spec: "a/A.tla", config: "a/B.cfg", expect: violated },
      { spec: "a/A.tla", config: "a/C.cfg", expect: violated, bug: { finding: 1, description: "x" }, mutation: "y" },
      { spec: "a/A.tla", config: "a/D.cfg", expect: "ok", mutation: "y" },
      { spec: "a/A.tla", config: "a/E.cfg", expect: { status: "invariant" }, mutation: "y" },
      { spec: "a/A.tla", config: "a/F.cfg", expect: violated, bug: { finding: "#4", description: "x" } },
    ]);
    assert.deepEqual(
      problems.map((problem) => problem.split(":")[0]),
      ["a/B.cfg", "a/C.cfg", "a/D.cfg", "a/E.cfg", "a/F.cfg"],
    );
  });

  it("rejects duplicates, missing files and private paths", () => {
    const root = mkdtempSync(join(tmpdir(), "verification-"));
    try {
      mkdirSync(join(root, "a"));
      writeFileSync(join(root, "a/A.tla"), "");
      writeFileSync(join(root, "a/A.cfg"), "");
      const problems = entryProblems([ok, ok, { spec: "a/A.tla", config: "a/Gone.cfg", expect: "ok" }, { spec: "a/private/S.tla", config: "a/private/S.cfg", expect: "ok" }], root);
      assert.equal(problems.length, 4);
      assert.match(problems[0], /listed twice/);
      assert.match(problems[1], /Gone\.cfg does not exist/);
      assert.match(problems[2], /private/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("lists every .cfg outside private/ folders and names the unlisted ones", () => {
    const root = mkdtempSync(join(tmpdir(), "verification-"));
    try {
      for (const dir of ["jobs", "auth/private"]) mkdirSync(join(root, dir), { recursive: true });
      for (const file of ["jobs/A.cfg", "jobs/B.cfg", "jobs/A.tla", "auth/private/S.cfg"]) writeFileSync(join(root, file), "");
      const configs = listConfigs(root);
      assert.deepEqual(configs, ["jobs/A.cfg", "jobs/B.cfg"]);
      assert.deepEqual(unlistedConfigs(configs, [{ config: "jobs/A.cfg" }]), ["jobs/B.cfg"]);
      assert.equal(isPrivate("auth/private/S.cfg"), true);
      assert.equal(isPrivate("auth/privateer/S.cfg"), false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("records every committed configuration in verification/expectations.json", () => {
    const { checks } = JSON.parse(readFileSync(join(repoRoot, EXPECTATIONS_FILE), "utf8"));
    const root = join(repoRoot, "verification");
    assert.deepEqual(entryProblems(checks, root), []);
    assert.deepEqual(unlistedConfigs(listConfigs(root), checks), []);
  });
});

describe("everystate command", () => {
  const files = everystateFiles("/tmp/everystate-x", "linux", "x64");

  it("runs the binary from EVERYSTATE when set", () => {
    const tool = everystateCommand({ EVERYSTATE: "/opt/everystate" }, files, () => true);
    assert.deepEqual(tool, { command: "/opt/everystate", prefix: [] });
  });

  it("runs the installed native binary for this platform, without node or npx in between", () => {
    assert.equal(files.native, "/tmp/everystate-x/node_modules/everystate/native/linux-x64/everystate");
    assert.deepEqual(everystateCommand({}, files, () => true), { command: files.native, prefix: [] });
    const windows = everystateFiles("C:\\tmp\\everystate-x", "win32", "x64");
    assert.equal(windows.native, "C:\\tmp\\everystate-x\\node_modules\\everystate\\native\\win32-x64\\everystate.exe");
  });

  it("falls back to the package launcher on this node when there is no native binary", () => {
    const tool = everystateCommand({}, files, () => false, "/opt/node/bin/node");
    assert.deepEqual(tool, { command: "/opt/node/bin/node", prefix: ["/tmp/everystate-x/node_modules/everystate/bin/everystate.mjs"] });
  });

  it("installs with this node first on PATH", () => {
    assert.equal(npmEnv({ PATH: "/usr/bin" }, "linux", "/opt/node/bin/node").PATH, "/opt/node/bin:/usr/bin");
    assert.match(npmEnv({ Path: "C:\\Windows" }, "win32", "C:\\node\\node.exe").Path, /^C:\\node;C:\\Windows$/);
  });
});

describe("shards", () => {
  const check = (config) => ({ spec: "a/A.tla", config, expect: "ok" });
  const checks = ["a/A.cfg", "a/B.cfg", "a/C.cfg", "a/D.cfg", "a/E.cfg", "a/F.cfg"].map(check);
  const seconds = { "a/A.cfg": 100, "a/B.cfg": 60, "a/C.cfg": 50 };

  it("reads i/n and rejects anything else", () => {
    assert.deepEqual(parseShard(undefined), { index: 1, count: 1 });
    assert.deepEqual(parseShard("2/4"), { index: 2, count: 4 });
    for (const text of ["0/4", "5/4", "1/0", "2", "a/b"]) assert.throws(() => parseShard(text));
  });

  it("orders the slowest first and untimed configurations by name", () => {
    assert.deepEqual(
      bySeconds(checks, seconds).map(({ config }) => config),
      ["a/A.cfg", "a/B.cfg", "a/C.cfg", "a/D.cfg", "a/E.cfg", "a/F.cfg"],
    );
  });

  it("puts every configuration in exactly one part, balanced by seconds", () => {
    const parts = [1, 2].map((index) => shardOf(checks, seconds, { index, count: 2 }).map(({ config }) => config));
    assert.deepEqual(parts, [["a/A.cfg", "a/D.cfg", "a/E.cfg", "a/F.cfg"], ["a/B.cfg", "a/C.cfg"]]);
    assert.deepEqual(shardOf(checks, seconds, { index: 1, count: 1 }), bySeconds(checks, seconds));
    assert.equal(UNTIMED_SECONDS > 0, true);
  });

  it("splits the committed expectations into parts that cover each configuration once", () => {
    const { checks: committed } = JSON.parse(readFileSync(join(repoRoot, EXPECTATIONS_FILE), "utf8"));
    const { seconds: timings } = JSON.parse(readFileSync(join(repoRoot, TIMINGS_FILE), "utf8"));
    for (const count of [2, 4]) {
      const parts = Array.from({ length: count }, (_, index) => shardOf(committed, timings, { index: index + 1, count }).map(({ config }) => config));
      assert.deepEqual(parts.flat().sort(), committed.map(({ config }) => config).sort());
    }
  });

  it("records the configurations that took a second or more, rounded, and forgets the ones now faster", () => {
    const outcomes = [
      { check: check("a/A.cfg"), seconds: 12.345 },
      { check: check("a/B.cfg"), seconds: 0.4 },
    ];
    assert.deepEqual(recordedTimings({ "a/B.cfg": 3, "a/Z.cfg": 2 }, outcomes), { "a/A.cfg": 12.3, "a/Z.cfg": 2 });
  });
});
