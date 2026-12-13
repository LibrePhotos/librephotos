import { fileURLToPath } from "node:url";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { loadEnv, searchForWorkspaceRoot } from "vite";
import { configDefaults, defineConfig } from "vitest/config";
import { localePreloadPlugin } from "./localePreload.ts";

// The shared API client (packages/api-client) ships TypeScript source and is
// compiled as part of this app, through an alias rather than an installed
// dependency (tsconfig.json mirrors it under "paths"). This app stays a
// standalone Yarn project; it is not part of the root npm workspace.
const apiClientSrc = fileURLToPath(new URL("../../packages/api-client/src", import.meta.url));
const photoEditorSrc = fileURLToPath(new URL("../../packages/photo-editor/src", import.meta.url));
const appSrc = fileURLToPath(new URL("./src", import.meta.url));
const photoEditorHost = `${appSrc}/components/editor/photoEditorHost.ts`;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const publicUrl = env.PUBLIC_URL || env.VITE_PUBLIC_URL || "/";

  // Why Did You Render. Under the automatic JSX runtime, elements are created
  // by jsxDEV() rather than React.createElement, so the React patch that
  // src/wdyr.ts applies never sees them. WDYR ships a jsx-dev-runtime wrapper
  // for exactly this; point the transform at it. Only when WDYR is actually
  // switched on, so a normal dev server keeps the stock transform.
  const wdyr = mode !== "production" && env.VITE_APP_WDYR === "true";

  // Native dev without the nginx proxy: forward the backend paths to it, so
  // the app stays same-origin (VITE_PUBLIC_URL unset).
  const backend = env.VITE_BACKEND_URL;
  const proxy = backend
    ? Object.fromEntries(["/api", "/media"].map(p => [p, { target: backend, changeOrigin: true }]))
    : undefined;

  return {
    base: publicUrl,
    plugins: [
      // Code splitting only picks up `component` & co. passed in the
      // createFileRoute(...)({...}) options, and never an identifier that is
      // also exported from the route file. Under vitest it is switched off, so
      // tests that mock @tanstack/react-router get the real component back
      // rather than a lazyRouteComponent wrapper.
      //
      // The generated route tree is type-checked like the rest of src: its header leaves out
      // the generator's default `// @ts-nocheck`.
      tanstackRouter({
        target: "react",
        autoCodeSplitting: !process.env.VITEST,
        routeTreeFileHeader: ["/* eslint-disable */", "// noinspection JSUnusedGlobalSymbols"],
      }),
      react(wdyr ? { jsxImportSource: "@welldone-software/why-did-you-render" } : {}),
      localePreloadPlugin(),
    ],
    resolve: {
      alias: [
        { find: /^@librephotos\/api-client$/, replacement: `${apiClientSrc}/index.ts` },
        { find: /^@librephotos\/api-client\/(schemas|transport|hooks)$/, replacement: `${apiClientSrc}/$1/index.ts` },
        { find: /^@librephotos\/api-client\/core$/, replacement: `${apiClientSrc}/core.ts` },
        { find: /^@librephotos\/photo-editor-host$/, replacement: photoEditorHost },
        { find: /^@librephotos\/photo-editor\/(.+)$/, replacement: `${photoEditorSrc}/$1` },
      ],
      // Bare imports inside packages/api-client would otherwise resolve
      // upwards from packages/, which finds the root npm workspace's copies
      // (React 19, a second @tanstack/react-query whose QueryClient context the
      // app's provider never fills) or nothing at all. Always use this app's.
      // typescript: the api-client test that reads the endpoint return types with the checker.
      dedupe: [
        "react",
        "react-dom",
        "@tanstack/react-query",
        "zod",
        "typescript",
        "i18next",
        "react-i18next",
        "@tabler/icons-react",
      ],
    },
    appType: "spa",
    server: {
      host: "0.0.0.0",
      port: 3000,
      proxy,
      // The dev server only serves files under the workspace root by default.
      fs: { allow: [searchForWorkspaceRoot(process.cwd()), apiClientSrc, photoEditorSrc] },
    },
    build: {
      assetsDir: "assets",
      emptyOutDir: true,
    },
    // maplibre-gl 6 starts its worker as a module worker (see util/maplibreWorker.ts).
    worker: { format: "es" },
    test: {
      globals: true,
      projects: [
        {
          extends: true,
          test: {
            name: "web",
            environment: "jsdom",
            setupFiles: "./src/setupTests.ts",
            // e2e/ is the Playwright suite, run by its own runner against a live stack.
            exclude: [...configDefaults.exclude, "e2e/**"],
            css: true,
          },
        },
        {
          // packages/api-client's own suite (node tests, no React, no jsdom setup),
          // run against this app's zod and React Query: `resolve.dedupe` above
          // sends the package's bare imports here. Its own CI job (api-client.yml)
          // runs the same files against the mobile app's versions.
          extends: true,
          test: {
            name: "api-client",
            environment: "node",
            dir: apiClientSrc,
            include: ["**/*.test.ts"],
          },
        },
        {
          extends: true,
          test: {
            name: "photo-editor",
            environment: "jsdom",
            setupFiles: "./src/setupTests.ts",
            dir: photoEditorSrc,
            include: ["**/*.test.{ts,tsx}"],
            css: true,
          },
        },
      ],
      reporters: ["verbose"],
      coverage: {
        reporter: ["text", "json", "html"],
        include: ["src/**/*", "../../packages/photo-editor/src/**/*"],
        allowExternal: true,
        exclude: [],
      },
    },
  };
});
