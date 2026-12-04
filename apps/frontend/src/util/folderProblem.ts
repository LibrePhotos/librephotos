import type { DirTree } from "@librephotos/api-client";
import type { ParseKeys, TFunction } from "i18next";

const PROBLEM_KEYS: Partial<Record<string, ParseKeys>> = {
  folder_missing: "directorypicker.missing",
  not_a_folder: "directorypicker.notafolder",
  folder_unreadable: "directorypicker.unreadable",
  folder_blocked_by_macos: "directorypicker.blockedbymacos",
  drive_not_connected: "directorypicker.drivenotconnected",
};

const notAllowed = (t: TFunction, tops: readonly DirTree[]) => {
  const [first, ...others] = tops;
  if (!first) return null;
  return others.length === 0
    ? t("directorypicker.notallowedoutside", { path: first.absolute_path })
    : t("directorypicker.notallowed");
};

export function folderProblemText(t: TFunction, code: string | null, tops: readonly DirTree[] = []): string | null {
  if (code === "folder_not_allowed") return notAllowed(t, tops);
  const key = code === null ? undefined : PROBLEM_KEYS[code];
  return key ? t(key) : null;
}
