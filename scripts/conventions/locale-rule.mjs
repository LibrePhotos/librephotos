import { execFileSync } from "node:child_process";

const TRANSLATED = [/^apps\/frontend\/src\/locales\/(?!en\/)[^/]+\//, /^apps\/mobile\/src\/i18n\/locales\/(?!(?:en|index)\.)[^/]+$/];
const WEBLATE_COMMITTER = "hosted@weblate.org";
const TRAILER = /^Locale-edit: \S.*$/m;

export const isTranslatedLocale = (path) => TRANSLATED.some((pattern) => pattern.test(path));

export const commitMayEditLocales = (commit) => commit.committerEmail === WEBLATE_COMMITTER || TRAILER.test(commit.message);

export function localeViolation(files, commits, { uncommitted = [] } = {}) {
  const touched = files.filter((file) => isTranslatedLocale(file.path)).map((file) => file.path);
  if (touched.length === 0) return null;
  const unauthorized = commits.filter((commit) => !commitMayEditLocales(commit));
  const dirty = uncommitted.filter(isTranslatedLocale);
  if (unauthorized.length === 0 && dirty.length === 0) return null;
  return { files: touched, commits: unauthorized.map((commit) => `${commit.sha.slice(0, 10)} ${commit.subject}`), uncommitted: dirty };
}

export function localeCommits(cwd, base, head) {
  const mergeBase = execFileSync("git", ["merge-base", base, head ?? "HEAD"], { cwd, encoding: "utf8" }).trim();
  const paths = ["apps/frontend/src/locales", "apps/mobile/src/i18n/locales"];
  const log = execFileSync("git", ["log", "--format=%H%x1f%ce%x1f%s%x1f%B%x1e", `${mergeBase}..${head ?? "HEAD"}`, "--", ...paths], { cwd, encoding: "utf8" });
  return log
    .split("\x1e")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [sha, committerEmail, subject, message] = entry.split("\x1f");
      return { sha, committerEmail, subject, message };
    })
    .filter((commit) => {
      const changed = execFileSync("git", ["diff-tree", "--no-commit-id", "--name-only", "-r", commit.sha], { cwd, encoding: "utf8" }).split("\n");
      return changed.some(isTranslatedLocale);
    });
}

export function uncommittedLocales(cwd) {
  const out = execFileSync("git", ["status", "--porcelain", "--", "apps/frontend/src/locales", "apps/mobile/src/i18n/locales"], { cwd, encoding: "utf8" });
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(3));
}
