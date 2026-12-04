import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLibraryPreparationQuery, useStartRecognitionMutation } from "../../api_client/jobs/hooks";
import { i18nResolvedLanguage } from "../../i18n";
import { searchPreparation } from "./searchPreparation";

export type PendingSearch = Readonly<{
  title: string;
  description: string;
  action?: Readonly<{ actionLabel: string; onAction: () => void; actionLoading: boolean }>;
}>;

export function useSearchPreparation(refetch: () => Promise<unknown>): PendingSearch | undefined {
  const { t } = useTranslation();
  const { data: preparation } = useLibraryPreparationQuery({ watch: true });
  const { mutate: startRecognition, isPending: isStarting } = useStartRecognitionMutation();
  const locale = i18nResolvedLanguage();

  const pending = useMemo(() => {
    if (preparation === undefined) return undefined;
    const found = searchPreparation(preparation, locale, t);
    if (found === undefined) return undefined;
    const { title, description, canTryAgain } = found;
    const action = {
      actionLabel: t("preparation.tryagain"),
      onAction: () => startRecognition(),
      actionLoading: isStarting,
    };
    return canTryAgain ? { title, description, action } : { title, description };
  }, [preparation, locale, t, startRecognition, isStarting]);

  const [shown, setShown] = useState(pending);
  if (pending !== undefined && pending !== shown) setShown(pending);
  const isOver = pending === undefined && shown !== undefined;
  useEffect(() => {
    if (!isOver) return undefined;
    let isCurrent = true;
    void refetch().finally(() => {
      if (isCurrent) setShown(undefined);
    });
    return () => {
      isCurrent = false;
    };
  }, [isOver, refetch]);

  return pending ?? shown;
}
