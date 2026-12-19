// node --test scripts/check-shared-deps.test.mjs
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  collect,
  findLocalDbProblems,
  findPhotoEditorProblems,
  findProblems,
  satisfies,
  parseBunLock,
  versionFromBunLock,
  versionFromPackageLock,
} from "./check-shared-deps.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Versions that agree: what the repo has at the time of writing. */
function agreeing() {
  return {
    peers: { zod: "^4.0.0", react: "^19.2.0", "@tanstack/react-query": "^5.96.0" },
    installed: {
      web: { zod: "4.6.6", react: "19.3.0", "@tanstack/react-query": "5.104.2" },
      mobile: { zod: "4.6.6", react: "19.2.3", "@tanstack/react-query": "5.103.2" },
      "api-client (dev)": { zod: "4.6.6", react: "19.2.3", "@tanstack/react-query": "5.103.2" },
      desktop: { zod: "4.6.7", react: "19.3.1" },
    },
  };
}

describe("satisfies", () => {
  const cases = [
    ["4.6.6", "^4.0.0", true],
    ["4.6.6", "^4", true],
    ["5.0.0", "^4", false],
    ["3.25.76", "^4.0.0", false],
    ["3.25.76", "^3.23.0 || ^4.0.0", true],
    ["0.2.9", "^0.2.3", true],
    ["0.3.0", "^0.2.3", false],
    ["5.96.4", "~5.96.0", true],
    ["5.97.0", "~5.96.0", false],
    ["19.2.3", "19.2.3", true],
    ["19.2.4", "19.2.3", false],
    ["19.3.0", ">=18", true],
    ["17.0.2", ">=18", false],
    ["19.3.0", ">=19.2.0 <20", true],
    ["20.0.0", ">=19.2.0 <20", false],
    ["1.2.3", "*", true],
    ["1.2.3", "1.x", true],
  ];
  for (const [version, range, expected] of cases) {
    it(`${version} ${expected ? "satisfies" : "does not satisfy"} ${range}`, () => {
      assert.equal(satisfies(version, range), expected);
    });
  }

  it("refuses syntax it does not understand rather than guessing", () => {
    assert.throws(() => satisfies("1.2.3", "1.0.0 - 2.0.0"), /unsupported range/);
    assert.throws(() => satisfies("1.2.3-beta.1", "^1"), /unsupported version/);
  });
});

describe("lockfile readers", () => {
  it("reads the version bun.lock installs at the top of node_modules, trailing commas and all", () => {
    const lock = parseBunLock(
      [
        "{",
        '  "lockfileVersion": 2,',
        '  "packages": {',
        '    "@tanstack/react-query": ["@tanstack/react-query@5.104.2", "", { "dependencies": { "@tanstack/query-core": "5.104.2" } }, "sha512-x"],',
        '    "zod": ["zod@4.6.6", "", {}, "sha512-y"],',
        '    "other/zod": ["zod@3.25.76", "", {}, "sha512-z"],',
        "  },",
        "}",
      ].join("\n")
    );
    assert.equal(versionFromBunLock(lock, "@tanstack/react-query"), "5.104.2");
    assert.equal(versionFromBunLock(lock, "zod"), "4.6.6");
    assert.equal(versionFromBunLock(lock, "react"), undefined);
  });

  it("resolves a workspace's import like Node: nested copy first, then the hoisted one", () => {
    const lock = {
      packages: {
        "node_modules/zod": { version: "3.25.76" },
        "apps/mobile/node_modules/zod": { version: "4.6.6" },
      },
    };
    assert.equal(versionFromPackageLock(lock, "apps/mobile", "zod"), "4.6.6");
    assert.equal(versionFromPackageLock(lock, "packages/api-client", "zod"), "3.25.76");
    assert.equal(versionFromPackageLock(lock, "apps/mobile", "react"), undefined);
  });
});

describe("findProblems", () => {
  it("passes on the repository as it is", () => {
    assert.deepEqual(findProblems(collect(repoRoot)), []);
  });

  it("passes when the versions agree", () => {
    assert.deepEqual(findProblems(agreeing()), []);
  });

  it("fails when the package's zod peer is set back to zod 3", () => {
    const facts = agreeing();
    facts.peers.zod = "^3.23.0";
    const problems = findProblems(facts);
    assert.equal(problems.length, 4);
    assert.match(problems[0], /web: zod 4\.6\.6 does not satisfy the packages\/api-client peer range \^3\.23\.0/);
  });

  it("fails when mobile is on zod 3 while the web is on zod 4", () => {
    const facts = agreeing();
    facts.peers.zod = "^3.23.0 || ^4.0.0";
    facts.installed.mobile.zod = "3.25.76";
    assert.deepEqual(findProblems(facts), [
      "zod majors differ: web 4.6.6, mobile 3.25.76, desktop 4.6.7. The shared schemas run under all of them; bump zod in every manifest together",
    ]);
  });

  it("fails when the desktop app is on another zod major, and checks only the peers it declares", () => {
    const facts = agreeing();
    facts.peers.zod = "^4.0.0 || ^5.0.0";
    facts.installed.desktop.zod = "5.0.0";
    assert.deepEqual(findProblems(facts), [
      "zod majors differ: web 4.6.6, mobile 4.6.6, desktop 5.0.0. The shared schemas run under all of them; bump zod in every manifest together",
    ]);
  });

  it("reads the desktop app's own lockfile, zod always and React Query only when declared", () => {
    const { desktop } = collect(repoRoot).installed;
    assert.ok(desktop.zod, "apps/desktop must declare zod: the shared schemas run on it");
    assert.equal("@tanstack/react-query" in desktop, false);
  });

  it("fails when a consumer's React Query is below the peer floor", () => {
    const facts = agreeing();
    facts.installed.web["@tanstack/react-query"] = "5.62.0";
    assert.deepEqual(findProblems(facts), [
      "web: @tanstack/react-query 5.62.0 does not satisfy the packages/api-client peer range ^5.96.0",
    ]);
  });

  it("fails when a consumer's React is outside the peer range", () => {
    const facts = agreeing();
    facts.installed.mobile.react = "18.3.1";
    assert.deepEqual(findProblems(facts), [
      "mobile: react 18.3.1 does not satisfy the packages/api-client peer range ^19.2.0",
    ]);
  });

  it("fails when the package's own dev install is outside its peer range", () => {
    const facts = agreeing();
    facts.installed["api-client (dev)"].zod = "3.25.76";
    assert.deepEqual(findProblems(facts), [
      "api-client (dev): zod 3.25.76 does not satisfy the packages/api-client peer range ^4.0.0",
    ]);
  });

  it("fails when a peer is not declared or a consumer has no lockfile entry", () => {
    const facts = agreeing();
    delete facts.peers.react;
    facts.installed.web.zod = undefined;
    assert.deepEqual(findProblems(facts), [
      "web: zod is not installed (no lockfile entry)",
      "packages/api-client does not declare react as a peer dependency",
    ]);
  });
});

describe("findLocalDbProblems", () => {
  const agreeingLocalDb = () => ({
    peers: { "drizzle-orm": "^0.45.2" },
    installed: { mobile: { "drizzle-orm": "0.45.3" }, "local-db (dev)": { "drizzle-orm": "0.45.3" } },
    nested: [],
  });

  it("passes on the repository as it is", () => {
    assert.deepEqual(findLocalDbProblems(collect(repoRoot).localDb), []);
  });

  it("fails when the mobile app's drizzle-orm is outside the package's peer range", () => {
    const facts = agreeingLocalDb();
    facts.installed.mobile["drizzle-orm"] = "0.44.0";
    assert.match(findLocalDbProblems(facts).join("\n"), /mobile: drizzle-orm 0\.44\.0 does not satisfy/);
  });

  it("fails on a second, nested drizzle-orm", () => {
    const facts = agreeingLocalDb();
    facts.nested = ["apps/mobile/node_modules/drizzle-orm"];
    assert.match(findLocalDbProblems(facts).join("\n"), /second copy/);
  });
});

describe("findPhotoEditorProblems", () => {
  it("passes on the repository as it is", () => {
    const facts = collect(repoRoot).photoEditor;
    assert.ok(Object.keys(facts.peers).includes("react"));
    assert.deepEqual(findPhotoEditorProblems(facts), []);
  });

  it("fails when an app's copy is outside the package's peer range, or missing", () => {
    const facts = { peers: { react: "^19.2.0" }, installed: { web: { react: "18.3.1" }, desktop: {} } };
    assert.deepEqual(findPhotoEditorProblems(facts), [
      "web: react 18.3.1 does not satisfy the packages/photo-editor peer range ^19.2.0",
      "desktop: react is not installed (no lockfile entry)",
    ]);
  });
});
