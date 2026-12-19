import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { backendTestModules, plan } from "./check-changed.mjs";

const areas = (paths, options = {}) => [...new Set(plan(paths, { base: "origin/dev", ...options }).map((step) => step.area))];

describe("check-changed plan", () => {
  it("runs only the conventions check when nothing changed", () => {
    assert.deepEqual(areas([]), ["conventions"]);
  });

  it("runs the web, package and mobile checks for an api-client change", () => {
    assert.deepEqual(areas(["packages/api-client/src/endpoints/index.ts"]), ["web", "api-client", "mobile", "conventions"]);
  });

  it("runs the web checks for a photo editor change, with the tests of the changed file", () => {
    const path = "packages/photo-editor/src/state/session.ts";
    assert.deepEqual(areas([path]), ["web", "conventions"]);
    const commands = plan([path], { base: "origin/dev" }).map((step) => step.command.join(" "));
    assert.ok(commands.includes("bun test --parallel --pass-with-no-tests --changed=origin/dev ./ ../../packages/photo-editor/src"));
  });

  it("runs the backend's static checks, its infra tests and the changed test modules", () => {
    const steps = plan(["apps/backend/api/views/lenses.py", "apps/backend/api/tests/stats/test_lenses.py"], { base: "origin/dev" });
    const tests = steps.find((step) => step.django);
    assert.deepEqual(tests?.command.slice(-3), ["test", "api.tests.infra", "api.tests.stats.test_lenses"]);
    assert.ok(steps.some((step) => step.command.includes("--check") && step.command.includes("scripts/openapi_schema.py")));
  });

  it("leaves out changed infra test modules, which api.tests.infra already runs", () => {
    const tests = plan(["apps/backend/api/tests/infra/test_module_layout.py"], { base: "origin/dev" }).find((step) => step.django);
    assert.deepEqual(tests?.command.slice(-2), ["test", "api.tests.infra"]);
  });

  it("runs every script test file, not the scripts directory", () => {
    const scripts = plan(["scripts/check-changed.mjs"], { base: "origin/dev" }).find((step) => step.area === "scripts");
    assert.deepEqual(scripts?.command, ["node", "--test", "scripts/*.test.mjs"]);
  });

  it("runs the whole backend suite with --full", () => {
    const tests = plan(["apps/backend/api/views/lenses.py"], { base: "origin/dev", full: true }).find((step) => step.django);
    assert.deepEqual(tests?.command.slice(-2), ["api.tests", "nextcloud"]);
  });

  it("runs only the web tests related to the changed sources unless --full", () => {
    const paths = ["packages/api-client/src/endpoints/index.ts", "apps/frontend/src/locales/en/translation.json"];
    const commands = (options) => plan(paths, { base: "origin/dev", ...options }).filter((step) => step.area === "web").map((step) => step.command.join(" "));
    assert.ok(commands().includes("bun test --parallel --pass-with-no-tests --changed=origin/dev ./ ../../packages/photo-editor/src"));
    assert.ok(commands().includes("bun test --parallel --pass-with-no-tests --environment=node --changed=origin/dev ../../packages/api-client/src"));
    assert.ok(!commands().includes("bun run test"));
    assert.ok(commands({ full: true }).includes("bun run test"));
  });

  it("typechecks mobile for a shared package change and runs its whole check for a mobile change", () => {
    const mobile = (paths, options) => plan(paths, { base: "origin/dev", ...options }).filter((step) => step.area === "mobile").map((step) => step.command[2]);
    assert.deepEqual(mobile(["packages/api-client/src/endpoints/index.ts"]), ["typecheck"]);
    assert.deepEqual(mobile(["packages/api-client/src/endpoints/index.ts"], { full: true }), ["check"]);
    assert.deepEqual(mobile(["apps/mobile/src/app.tsx"]), ["check"]);
    assert.deepEqual(mobile(["apps/frontend/src/components/whatsnew/releases.json"]), ["check"]);
  });

  it("builds the docs only with --full", () => {
    const docs = (options) => plan(["apps/docs/docs/index.md"], { base: "origin/dev", ...options }).filter((step) => step.area === "docs").map((step) => step.command.join(" "));
    assert.deepEqual(docs(), ["node scripts/check-translation.mjs"]);
    assert.deepEqual(docs({ full: true }), ["node scripts/check-translation.mjs", "bun run build"]);
  });

  it("diffs the conventions check against the given base", () => {
    const last = plan([], { base: "main" }).at(-1);
    assert.deepEqual(last?.command, ["node", "scripts/check-conventions.mjs", "--base", "main"]);
  });

  it("turns changed test files into dotted modules and skips other files", () => {
    assert.deepEqual(
      backendTestModules(["apps/backend/api/tests/infra/test_x.py", "apps/backend/api/views/x.py", "apps/backend/nextcloud/tests/test_y.py"]),
      ["api.tests.infra.test_x", "nextcloud.tests.test_y"],
    );
  });
});
