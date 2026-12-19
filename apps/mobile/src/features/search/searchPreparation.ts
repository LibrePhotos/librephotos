import type { LibraryPreparation } from "@librephotos/api-client";
import type { TFunction } from "i18next";
import { formatBytes } from "@/lib/format";

export type SearchPreparation = {
  title: string;
  description: string;
  actionLabel?: string;
};

function isFirstScan({ scan }: LibraryPreparation): boolean {
  return scan.last_finished_job === null && (scan.state === "waiting" || scan.state === "running");
}

function isBehindDownload({ scan, download }: LibraryPreparation): boolean {
  return download !== null && scan.current === 0;
}

function waitingText(preparation: LibraryPreparation, t: TFunction): string | null {
  const { recognition, download } = preparation;
  if (recognition.state === "running") {
    if (recognition.target <= recognition.current) return null;
    return t("search.preparation.recognising", { current: recognition.current, count: recognition.target });
  }
  if (recognition.state !== "waiting" && !isFirstScan(preparation)) return null;
  if (download === null) return t("search.preparation.waiting");
  return t("search.preparation.downloading", {
    received: formatBytes(download.received_bytes),
    total: formatBytes(download.total_bytes),
  });
}

export function searchPreparation(preparation: LibraryPreparation, t: TFunction): SearchPreparation | undefined {
  const { scan, recognition } = preparation;
  const title = t("search.preparation.title");
  const isFirst = isFirstScan(preparation);
  if (isFirst && scan.target > scan.current && !isBehindDownload(preparation)) {
    return { title, description: t("search.preparation.reading", { current: scan.current, count: scan.target }) };
  }
  if (recognition.state === "download_failed" && !isFirst) {
    return {
      title: t("search.preparation.missingTitle"),
      description: t("search.preparation.failed"),
      actionLabel: t("search.preparation.tryAgain"),
    };
  }
  if (recognition.state === "models_missing" && !isFirst) {
    return {
      title: t("search.preparation.missingTitle"),
      description: t("search.preparation.missing"),
      actionLabel: t("search.preparation.download"),
    };
  }
  const description = waitingText(preparation, t);
  return description === null ? undefined : { title, description };
}

export function isPreparing(preparation: LibraryPreparation): boolean {
  const { state } = preparation.recognition;
  const scanOpen = preparation.scan.state === "waiting" || preparation.scan.state === "running";
  return scanOpen || preparation.download !== null || state === "waiting" || state === "running";
}
