import type { LibraryPreparation } from "@librephotos/api-client";
import type { TFunction } from "i18next";
import { downloadedLabel } from "./timelinePreparation";

type SearchPreparation = Readonly<{
  title: string;
  description: string;
  canTryAgain: boolean;
}>;

function isBeforeFirstPhoto({ scan }: LibraryPreparation): boolean {
  return scan.state === "waiting" || (scan.state === "running" && scan.last_finished_job === null);
}

function waitingText(preparation: LibraryPreparation, locale: string, t: TFunction): string | null {
  const { recognition, download } = preparation;
  if (recognition.state === "running") {
    if (recognition.target <= recognition.current) return null;
    return t("preparation.search.recognising", { current: recognition.current, count: recognition.target });
  }
  if (recognition.state !== "waiting" && !isBeforeFirstPhoto(preparation)) return null;
  return download === null
    ? t("preparation.search.waiting")
    : t("preparation.search.downloading", { progress: downloadedLabel(download, locale, t) });
}

export function searchPreparation(
  preparation: LibraryPreparation,
  locale: string,
  t: TFunction
): SearchPreparation | undefined {
  const { scan, recognition } = preparation;
  const title = t("preparation.search.title");
  if (scan.state === "running" && scan.target > scan.current) {
    const description = t("preparation.search.reading", { current: scan.current, count: scan.target });
    return { title, description, canTryAgain: false };
  }
  if (recognition.state === "models_missing" && !isBeforeFirstPhoto(preparation)) {
    return {
      title: t("preparation.search.missingtitle"),
      description: t("preparation.search.missing"),
      canTryAgain: true,
    };
  }
  const description = waitingText(preparation, locale, t);
  return description === null ? undefined : { title, description, canTryAgain: false };
}
