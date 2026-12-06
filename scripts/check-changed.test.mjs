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

  it("runs the backend's static checks, its infra tests and the changed test modules", () => {
    const steps = plan(["apps/backend/api/views/lenses.py", "apps/backend/api/tests/stats/test_lenses.py"], { base: "origin/dev" });
    const tests = steps.find((step) => step.django);
    assert.deepEqual(tests?.command.slice(-3), ["test", "api.tests.infra", "api.tests.stats.test_lenses"]);
    assert.ok(steps.some((step) => step.command.includes("--check") && step.command.includes("scripts/openapi_schema.py")));
  });

  it("runs the whole backend suite with --full", () => {
    const tests = plan(["apps/backend/api/views/lenses.py"], { base: "origin/dev", full: true }).find((step) => step.django);
    assert.deepEqual(tests?.command.slice(-2), ["api.tests", "nextcloud"]);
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
