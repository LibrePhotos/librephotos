import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useAccessToken } from "../../api_client/auth/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { useListPreparation } from "../preparation/useListPreparation";
import { useWatchedEmptyText, type WatchedList } from "./useWatchedEmptyText";

/**
 * A regular user an admin has not given a scan folder yet. Only an admin can
 * set it, so "Go to Library" would be a dead end for them.
 */
export function useHasNoScanDirectory(): boolean {
  const { data: auth } = useAccessToken();
  const { data: userSelfDetails } = useCurrentUserSelfDetailsQuery();
  return !!auth?.access && !auth.access.is_admin && !!userSelfDetails && !userSelfDetails.scan_directory;
}

export function useScanEmptyStateAction(description: string, isEmpty: boolean, list: WatchedList) {
  const { t } = useTranslation();
  const hasNoScanDirectory = useHasNoScanDirectory();
  const preparing = useListPreparation({ isEmpty, fillsByItself: true });
  const watched = useWatchedEmptyText(list);
  return useMemo(
    () =>
      preparing ??
      (hasNoScanDirectory
        ? {
            description: t("emptystate.photos.noscandirectory"),
            actionLabel: t("sidemenu.sharedwithyou"),
            actionLink: "/sharing/withme/albums",
          }
        : {
            description: watched ?? description,
            actionLabel: t("emptystate.goToLibrary"),
            actionLink: "/library",
          }),
    [t, preparing, hasNoScanDirectory, watched, description]
  );
}
