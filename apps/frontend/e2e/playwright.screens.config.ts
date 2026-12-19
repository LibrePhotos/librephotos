import { defineConfig } from "@playwright/test";
import { STORAGE_STATE } from "./playwright.config";

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: "./screens",
  outputDir: "./test-results/screens",
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  reporter: isCI ? [["github"], ["list"]] : [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080",
    // Shots show the English UI in UTC, without animations.
    locale: "en-US",
    timezoneId: "UTC",
    reducedMotion: "reduce",
    actionTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testDir: "./tests", testMatch: /auth\.setup\.ts/, teardown: "docs-manifest" },
    { name: "screens", testMatch: /screens\.spec\.ts/, dependencies: ["setup"], use: { storageState: STORAGE_STATE } },
    { name: "docs-manifest", testMatch: /docs-manifest\.teardown\.ts/ },
    { name: "unit", testMatch: /\.test\.ts/ },
  ],
});
