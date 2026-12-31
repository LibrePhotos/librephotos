import type { DirTree, FolderKind } from "@librephotos/api-client";
import type { ParseKeys, TFunction } from "i18next";

const KIND_KEYS: Partial<Record<FolderKind, ParseKeys>> = {
  pictures: "directorypicker.pictures",
  desktop: "directorypicker.desktop",
  documents: "directorypicker.documents",
  downloads: "directorypicker.downloads",
};

const UNNAMED_DRIVE = /^[A-Z]:$/;

export function folderLabel(folder: DirTree, t: TFunction): string {
  if (folder.kind === "home") return t("directorypicker.home", { name: folder.title });
  const isDrive = folder.kind === "drive" || folder.kind === "system_drive";
  if (isDrive && UNNAMED_DRIVE.test(folder.title)) {
    return t("directorypicker.drive", { name: folder.title });
  }
  const key = folder.kind && KIND_KEYS[folder.kind];
  return key ? t(key) : folder.title;
}
