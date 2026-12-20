import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import { plugin } from "bun";

const root = import.meta.dir;
const requireFromRoot = createRequire(resolve(root, "package.json"));

process.env.MODE ??= "test";
process.env.DEV ??= "true";
process.env.BASE_URL ??= "/";

type GlobOptions = { query?: string; import?: string; eager?: boolean };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const posix = (path: string) => path.replaceAll("\\", "/");

const globKey = (pattern: string, dir: string, file: string) => {
  if (pattern.startsWith("/")) return `/${posix(relative(root, file))}`;
  const rel = posix(relative(dir, file));
  return rel.startsWith("../") ? rel : `./${rel}`;
};

const globBase = (pattern: string, dir: string) => {
  if (pattern.startsWith("/")) return { cwd: root, pattern: pattern.slice(1) };
  return { cwd: dir, pattern };
};

const loadRaw = (file: string) => readFileSync(file, "utf8");

const pick = (module: unknown, name: string | undefined) => {
  if (!name || !isRecord(module)) return module;
  if (name === "default" && !("default" in module)) return module;
  return module[name];
};

const globValue = (file: string, options: GlobOptions) => {
  const raw = options.query === "?raw";
  if (options.eager) {
    if (raw) return options.import ? loadRaw(file) : { default: loadRaw(file) };
    return pick(requireFromRoot(file), options.import);
  }
  return async () => {
    if (raw) return options.import ? loadRaw(file) : { default: loadRaw(file) };
    return pick(await import(file), options.import);
  };
};

const viteGlob = (dir: string, patterns: string | string[], options: GlobOptions = {}) => {
  const list = Array.isArray(patterns) ? patterns : [patterns];
  const excluded = list.filter(p => p.startsWith("!")).map(p => new Bun.Glob(p.slice(1)));
  const files = new Map<string, string>();
  for (const pattern of list.filter(p => !p.startsWith("!"))) {
    const base = globBase(pattern, dir);
    for (const match of new Bun.Glob(base.pattern).scanSync({ cwd: base.cwd, onlyFiles: true })) {
      const file = resolve(base.cwd, match);
      const key = globKey(pattern, dir, file);
      if (!excluded.some(glob => glob.match(key))) files.set(key, file);
    }
  }
  const entries = [...files.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(entries.map(([key, file]) => [key, globValue(file, options)]));
};

declare global {
  var __viteGlob: typeof viteGlob;
}
globalThis.__viteGlob = viteGlob;

const GLOB_CALL = /import\.meta\.glob\s*(?:<(?:[^<>]|<[^<>]*>)*>)?\s*\(/g;
const CLASS_NAME = /\.(-?[_a-zA-Z][\w-]*)/g;
const DEDUPED =
  /^(react|react-dom|@tanstack\/react-query|zod|typescript|i18next|react-i18next|@tabler\/icons-react)(\/.*)?$/;

const cssModule = (css: string) => {
  const classes: Record<string, string> = {};
  for (const match of css.replace(/url\([^)]*\)/g, "").matchAll(CLASS_NAME)) {
    if (match[1] !== undefined) classes[match[1]] = match[1];
  }
  return [
    `const css = ${JSON.stringify(css)};`,
    `if (typeof document !== "undefined") {`,
    `  const style = document.createElement("style");`,
    `  style.textContent = css;`,
    `  document.head.appendChild(style);`,
    `}`,
    `export default ${JSON.stringify(classes)};`,
  ].join("\n");
};

plugin({
  name: "vite-compat",
  setup(build) {
    build.onResolve({ filter: DEDUPED }, args => {
      if (!args.importer || !relative(root, args.importer).startsWith("..")) return undefined;
      return { path: requireFromRoot.resolve(args.path) };
    });
    build.onLoad({ filter: /\.module\.css$/ }, args => ({
      contents: cssModule(readFileSync(args.path, "utf8")),
      loader: "js",
    }));
    build.onLoad({ filter: /[\\/](src|packages[\\/](?:api-client|photo-editor))[\\/].*\.tsx?$/ }, args => {
      const source = readFileSync(args.path, "utf8");
      const loader = args.path.endsWith("x") ? "tsx" : "ts";
      if (!source.includes("import.meta.glob")) return { contents: source, loader };
      const dir = JSON.stringify(dirname(args.path));
      return { contents: source.replace(GLOB_CALL, `globalThis.__viteGlob(${dir}, `), loader };
    });
  },
});

if (typeof window !== "undefined") Reflect.deleteProperty(globalThis, "Worker");
