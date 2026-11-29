import { readFileSync } from "node:fs";
import { join } from "node:path";
import { exemptReason, versionOnly } from "./docs-rule.mjs";

export const STATEFUL_PATHS_FILE = "verification/stateful-paths.json";

export const VERIFICATION_PATHS = [/^verification\//];

const isVerification = (path) => VERIFICATION_PATHS.some((pattern) => pattern.test(path));

function splitAlternatives(body) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < body.length; index += 1) {
    if (body[index] === "{") depth += 1;
    else if (body[index] === "}") depth -= 1;
    else if (body[index] === "," && depth === 0) {
      parts.push(body.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(body.slice(start));
  return parts;
}

function closingBrace(glob, open) {
  let depth = 0;
  for (let index = open; index < glob.length; index += 1) {
    if (glob[index] === "{") depth += 1;
    else if (glob[index] === "}" && --depth === 0) return index;
  }
  throw new Error(`unbalanced brace in glob "${glob}"`);
}

function globSource(glob) {
  let source = "";
  let index = 0;
  while (index < glob.length) {
    const char = glob[index];
    if (glob.startsWith("**/", index)) {
      source += "(?:.*/)?";
      index += 3;
    } else if (glob.startsWith("**", index)) {
      source += ".*";
      index += 2;
    } else if (char === "*") {
      source += "[^/]*";
      index += 1;
    } else if (char === "?") {
      source += "[^/]";
      index += 1;
    } else if (char === "{") {
      const close = closingBrace(glob, index);
      source += `(?:${splitAlternatives(glob.slice(index + 1, close)).map(globSource).join("|")})`;
      index = close + 1;
    } else {
      source += char.replace(/[.+^$()|[\]\\]/g, "\\$&");
      index += 1;
    }
  }
  return source;
}

export function globToRegExp(glob) {
  return new RegExp(`^${globSource(glob)}$`);
}

export function readStatefulPaths(repoRoot) {
  return JSON.parse(readFileSync(join(repoRoot, STATEFUL_PATHS_FILE), "utf8"));
}

export function statefulMatcher({ include, exclude }) {
  const included = include.map(globToRegExp);
  const excluded = exclude.map(globToRegExp);
  return (path) => included.some((pattern) => pattern.test(path)) && !excluded.some((pattern) => pattern.test(path));
}

export function deadGlobs({ include, exclude }, paths) {
  return [...include, ...exclude].filter((glob) => {
    const pattern = globToRegExp(glob);
    return !paths.some((path) => pattern.test(path));
  });
}

export function verificationViolation(files, scope) {
  if (files.some((file) => isVerification(file.path) || isVerification(file.oldPath ?? file.path))) return null;
  const isStateful = statefulMatcher(scope);
  const sources = files
    .filter((file) => isStateful(file.path) || isStateful(file.oldPath ?? file.path))
    .filter((file) => !exemptReason(file.path))
    .filter((file) => !versionOnly(file))
    .map((file) => file.path);
  return sources.length === 0 ? null : { sources };
}
