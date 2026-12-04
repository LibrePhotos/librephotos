import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useLibraryPreparationQuery, useScanPhotosMutation } from "../../api_client/jobs/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { i18nResolvedLanguage } from "../../i18n";
import { firstScanText, timelinePreparation } from "./timelinePreparation";

type Options = Readonly<{
  isShown: boolean;
  isRefreshing: boolean;
}>;

export function useTimelinePreparation({ isShown, isRefreshing }: Options) {
  const { t } = useTranslation();
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { data: preparation, isLoading, failureCount } = useLibraryPreparationQuery({ watch: isShown });
  const { mutate: scan, isPending: isStarting } = useScanPhotosMutation();
  const folder = user?.scan_directory ?? "";
  const locale = i18nResolvedLanguage();

  const preparing = useMemo(
    () =>
      isShown && preparation !== undefined
        ? timelinePreparation({ preparation, folder, isRefreshing, isStarting, scanAgain: () => scan(), locale }, t)
        : undefined,
    [isShown, preparation, folder, isRefreshing, isStarting, scan, locale, t]
  );
  const firstScan = preparation === undefined ? null : firstScanText(preparation, t);
  return { preparing, firstScan, isChecking: isShown && isLoading && failureCount === 0 };
}
