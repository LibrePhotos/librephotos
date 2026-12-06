import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  EVERYSTATE_VERSION,
  EXPECTATIONS_FILE,
  entryProblems,
  everystateCommand,
  isPrivate,
  listConfigs,
  matches,
  parseResult,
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
  it("runs the binary from EVERYSTATE when set", () => {
    const tool = everystateCommand({ EVERYSTATE: "/opt/everystate" }, "linux", "/usr/bin/node");
    assert.equal(tool.command, "/opt/everystate");
    assert.deepEqual(tool.prefix, []);
  });

  it("runs the pinned npm package through npx, with this node first on PATH", () => {
    const tool = everystateCommand({ PATH: "/usr/bin" }, "linux", "/opt/node/bin/node");
    assert.equal(tool.command, "npx");
    assert.deepEqual(tool.prefix, ["--yes", `everystate@${EVERYSTATE_VERSION}`]);
    assert.equal(tool.shell, false);
    assert.equal(tool.env.PATH, "/opt/node/bin:/usr/bin");
    const windows = everystateCommand({ Path: "C:\\Windows" }, "win32", "C:\\node\\node.exe");
    assert.equal(windows.shell, true);
    assert.match(windows.env.Path, /^C:\\node;C:\\Windows$/);
  });
});
