import { fileURLToPath } from "node:url";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, searchForWorkspaceRoot } from "vite";
import { localePreloadPlugin } from "./localePreload.ts";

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
      // The generated route tree is type-checked like the rest of src: its header leaves out
      // the generator's default `// @ts-nocheck`.
      tanstackRouter({
        target: "react",
        autoCodeSplitting: true,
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
  };
});
