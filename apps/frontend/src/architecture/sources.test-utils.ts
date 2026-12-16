import { relative, resolve, sep } from "node:path";

const REPO = resolve("../..");

export const SOURCE_ROOTS = ["apps/frontend/src", "packages/photo-editor/src"] as const;

const globbed = import.meta.glob<string>(
  ["/src/**/*.{ts,tsx,css}", "/../../packages/photo-editor/src/**/*.{ts,tsx,css}"],
  { query: "?raw", import: "default", eager: true }
);

const repoPath = (key: string): string =>
  relative(REPO, resolve(key.replace(/^\//, "")))
    .split(sep)
    .join("/");

const NOT_APP_SOURCE = /\.(?:test|test-utils)\.tsx?$|\/src\/(?:__repro__\/|setupTests\.ts$|routeTree\.gen\.ts$)/;

export const appSources: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(globbed)
    .map(([key, source]) => [repoPath(key), source] as const)
    .filter(([path]) => !NOT_APP_SOURCE.test(path))
);

export const filesWith = (found: (source: string, path: string) => boolean): string[] =>
  Object.entries(appSources)
    .filter(([path, source]) => found(source, path))
    .map(([path]) => path);
