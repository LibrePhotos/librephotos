import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const SRC = fileURLToPath(new URL("..", import.meta.url));

const NOT_SHIPPED_TEXT = [/^locales\//, /^test\//, /^i18n\//, /^db\/bench\.ts$/, /^library\/dev\.ts$/];

export const isAppSource = (path: string) =>
  /\.(ts|tsx)$/.test(path) && !/\.test\.(ts|tsx)$/.test(path) && !path.endsWith(".d.ts") && !NOT_SHIPPED_TEXT.some(p => p.test(path));

export function appSources(): { path: string; text: string }[] {
  return readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(SRC, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .filter(isAppSource)
    .map(path => ({ path, text: readFileSync(join(SRC, path), "utf8") }));
}

export function flattenKeys(value: unknown, prefix = ""): [string, string][] {
  if (typeof value !== "object" || value === null) return [[prefix, String(value)]];
  return Object.entries(value).flatMap(([key, child]) => flattenKeys(child, prefix ? `${prefix}.${key}` : key));
}
