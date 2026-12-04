import type { LibraryPreparation } from "@librephotos/api-client";
import type { TFunction } from "i18next";
import { downloadedLabel, isBehindDownload } from "./timelinePreparation";

type SearchPreparation = Readonly<{
  title: string;
  description: string;
  actionLabel?: string;
}>;

function isFirstScan({ scan }: LibraryPreparation): boolean {
  return scan.last_finished_job === null && (scan.state === "waiting" || scan.state === "running");
}

function waitingText(preparation: LibraryPreparation, locale: string, t: TFunction): string | null {
  const { recognition, download } = preparation;
  if (recognition.state === "running") {
    if (recognition.target <= recognition.current) return null;
    return t("preparation.search.recognising", { current: recognition.current, count: recognition.target });
  }
  if (recognition.state !== "waiting" && !isFirstScan(preparation)) return null;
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
  const isFirst = isFirstScan(preparation);
  if (isFirst && scan.target > scan.current && !isBehindDownload(preparation)) {
    return { title, description: t("preparation.search.reading", { current: scan.current, count: scan.target }) };
  }
  if (recognition.state === "download_failed" && !isFirst) {
    return {
      title: t("preparation.search.missingtitle"),
      description: t("preparation.search.failed"),
      actionLabel: t("preparation.tryagain"),
    };
  }
  if (recognition.state === "models_missing" && !isFirst) {
    return {
      title: t("preparation.search.missingtitle"),
      description: t("preparation.search.missing"),
      actionLabel: t("preparation.search.download"),
    };
  }
  const description = waitingText(preparation, locale, t);
  return description === null ? undefined : { title, description };
}
