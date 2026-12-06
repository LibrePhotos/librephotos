import { useTranslation } from "react-i18next";
import { useAccessToken } from "../../api_client/auth/hooks";
import { useLibraryWatch } from "../preparation/useLibraryWatch";
import { useCanUpload } from "../upload/useCanUpload";

export type WatchedList = "photos" | "videos" | "screenshots" | "documents";

const COPIED = {
  photos: "emptystate.watched.photos",
  videos: "emptystate.watched.videos",
  screenshots: "emptystate.watched.screenshots",
  documents: "emptystate.watched.documents",
} as const;

const UPLOADED = {
  photos: "emptystate.uploaded.photos",
  videos: "emptystate.uploaded.videos",
  screenshots: "emptystate.uploaded.screenshots",
  documents: "emptystate.uploaded.documents",
} as const;

export function useWatchedEmptyText(list: WatchedList): string | undefined {
  const { t } = useTranslation();
  const watch = useLibraryWatch();
  const { data: auth } = useAccessToken();
  const uploads = useCanUpload() === "ready";
  if (watch === undefined) return undefined;
  if (uploads && auth?.access?.is_admin === false) return t(UPLOADED[list]);
  const later = [
    watch.limited ? t("emptystate.watched.laterlimited") : null,
    watch.network ? t("emptystate.watched.laternetwork") : null,
  ].filter(sentence => sentence !== null);
  const sooner = later.length > 0 ? [t("emptystate.watched.sooner")] : [];
  return [t(COPIED[list]), ...later, ...sooner].join(" ");
}
