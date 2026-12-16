import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const apiClientSrc = fileURLToPath(new URL("../../packages/api-client/src", import.meta.url));
const photoEditorSrc = fileURLToPath(new URL("../../packages/photo-editor/src", import.meta.url));
const photoEditorHost = fileURLToPath(new URL("./src/editor/photoEditorHost.ts", import.meta.url));
const localDb = fileURLToPath(new URL("../../packages/local-db", import.meta.url));

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  resolve: {
    alias: [
      { find: /^@librephotos\/api-client\/core$/, replacement: `${apiClientSrc}/core.ts` },
      { find: /^@librephotos\/photo-editor-host$/, replacement: photoEditorHost },
      { find: /^@librephotos\/photo-editor\/(.+)$/, replacement: `${photoEditorSrc}/$1` },
      { find: /^@librephotos\/local-db$/, replacement: `${localDb}/src/index.ts` },
    ],
    dedupe: ["zod", "drizzle-orm", "react", "react-dom", "i18next", "react-i18next", "@tabler/icons-react"],
  },
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] }, fs: { allow: [".", apiClientSrc, photoEditorSrc, localDb] } },
  build: { target: "es2023", sourcemap: false },
  test: {
    projects: [
      { extends: true, test: { name: "logic", include: ["src/**/*.test.ts"], environment: "node" } },
      { extends: true, test: { name: "dom", include: ["src/**/*.test.tsx"], environment: "jsdom" } },
    ],
  },
});
