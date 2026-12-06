import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useLibraryPreparationQuery } from "../../api_client/jobs/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import type { EmptyStateConfig } from "../photolist/PhotoListView";
import { useTimelinePreparation } from "./useTimelinePreparation";

type Options = Readonly<{
  isEmpty: boolean;
  fillsByItself: boolean;
}>;

export function useListPreparation({ isEmpty, fillsByItself }: Options): EmptyStateConfig | undefined {
  const { t } = useTranslation();
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { data: preparation } = useLibraryPreparationQuery({ watch: isEmpty });
  const isFirstScan = user?.photo_count === 0 || preparation?.scan.last_finished_job === null;
  const { preparing } = useTimelinePreparation({ isShown: isEmpty && isFirstScan, isRefreshing: false });
  return useMemo(() => {
    if (preparing === undefined || preparing.onAction !== undefined) return preparing;
    return {
      ...preparing,
      description: fillsByItself ? t("preparation.list.fills") : t("preparation.list.comeback"),
    };
  }, [preparing, fillsByItself, t]);
}
