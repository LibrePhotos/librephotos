import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { downloadUrl, RELEASE_ASSETS } from "../src/data/downloads.ts";
import {
  answersToSearch,
  CHIPS,
  COMPUTERS,
  GOALS,
  nextQuestion,
  parseAnswers,
  recogniseVisitor,
  recommend,
} from "../src/data/whichProgram.ts";

const answer = (goal, computer, chip = null) => ({ goal, computer, chip });

describe("recommend", () => {
  const TABLE = [
    ["find", "windows", null, "serverWindows"],
    ["find", "mac", "apple", "serverMac"],
    ["find", "mac", "intel", "viewerMacInsteadOfServer"],
    ["find", "linux", null, "serverLinux"],
    ["find", "docker", null, "docker"],
    ["look", "windows", null, "viewerWindows"],
    ["look", "mac", null, "viewerMac"],
    ["look", "mac", "apple", "viewerMac"],
    ["look", "mac", "intel", "viewerMac"],
    ["look", "linux", null, "viewerLinux"],
    ["look", "docker", null, "dockerInsteadOfViewer"],
    ["share", "windows", null, "serverWindowsShared"],
    ["share", "mac", "apple", "serverMacShared"],
    ["share", "mac", "intel", "otherComputer"],
    ["share", "linux", null, "serverLinuxShared"],
    ["share", "docker", null, "dockerShared"],
  ];

  for (const [goal, computer, chip, expected] of TABLE) {
    it(`${goal} on ${computer}${chip ? ` with ${chip}` : ""} is ${expected}`, () => {
      assert.equal(recommend(answer(goal, computer, chip)), expected);
    });
  }

  it("answers every complete set of answers and no incomplete one", () => {
    for (const goal of [...GOALS, null]) {
      for (const computer of [...COMPUTERS, null]) {
        for (const chip of [...CHIPS, null]) {
          const answers = answer(goal, computer, chip);
          assert.equal(recommend(answers) === null, nextQuestion(answers) !== null, JSON.stringify(answers));
        }
      }
    }
  });

  it("never gives an Intel Mac the program built for Apple chips", () => {
    for (const goal of GOALS) {
      assert.doesNotMatch(recommend(answer(goal, "mac", "intel")), /^serverMac/);
    }
  });
});

describe("nextQuestion", () => {
  it("asks for the chip only when the answer depends on it", () => {
    assert.equal(nextQuestion(answer("find", "mac")), "chip");
    assert.equal(nextQuestion(answer("share", "mac")), "chip");
    assert.equal(nextQuestion(answer("look", "mac")), null);
    assert.equal(nextQuestion(answer("find", "windows")), null);
  });
});

describe("the address", () => {
  it("keeps the answers", () => {
    const answers = answer("find", "mac", "intel");
    assert.deepEqual(parseAnswers(answersToSearch(answers)), answers);
    assert.equal(answersToSearch(answer(null, null)), "");
  });

  it("ignores values it does not know", () => {
    assert.deepEqual(parseAnswers("?goal=toString&computer=amiga&chip=&x=1"), answer(null, null));
  });
});

describe("recogniseVisitor", () => {
  const CASES = [
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/150.0 Safari/537.36", 10, "windows", false],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19.0 Safari/605.1.15",
      0,
      "mac",
      false,
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19.0 Safari/605.1.15",
      5,
      null,
      true,
    ],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile/15E148 Safari/604.1", 5, null, true],
    ["Mozilla/5.0 (Linux; Android 16; Pixel 10) Chrome/150.0 Mobile Safari/537.36", 5, null, true],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0", 0, "linux", false],
    ["Mozilla/5.0 (X11; CrOS x86_64 16000.0.0) AppleWebKit/537.36 Chrome/150.0 Safari/537.36", 0, null, false],
  ];

  for (const [userAgent, touchPoints, computer, onPhone] of CASES) {
    it(`reads ${userAgent.slice(13, 50)} with ${touchPoints} touch points`, () => {
      assert.deepEqual(recogniseVisitor(userAgent, touchPoints), { computer, onPhone });
    });
  }
});

describe("release downloads", () => {
  const workflow = (name) => fs.readFileSync(new URL(`../../../.github/workflows/${name}`, import.meta.url), "utf8");
  const BUILT_BY = {
    serverWindows: "standalone-windows.yml",
    serverMac: "standalone-macos.yml",
    viewerWindows: "desktop.yml",
    viewerMac: "desktop.yml",
  };

  it("names only files a release build attaches", () => {
    assert.deepEqual(Object.keys(BUILT_BY).sort(), Object.keys(RELEASE_ASSETS).sort());
    for (const [asset, file] of Object.entries(RELEASE_ASSETS)) {
      assert.match(workflow(BUILT_BY[asset]), new RegExp(`STABLE_\\w+: ${file.replaceAll(".", "\\.")}\\s`));
    }
  });

  it("always points at the latest release", () => {
    for (const asset of Object.keys(RELEASE_ASSETS)) {
      assert.match(downloadUrl(asset), /\/releases\/latest\/download\/[A-Za-z][\w-]*\.(exe|dmg)$/);
      assert.doesNotMatch(downloadUrl(asset), /\d+\.\d+\.\d+/);
    }
  });
});
