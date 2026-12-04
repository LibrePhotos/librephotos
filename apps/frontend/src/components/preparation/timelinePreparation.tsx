import type { LibraryPreparation } from "@librephotos/api-client";
import { IconAlertTriangle, IconFolderOff, IconPhoto } from "@tabler/icons-react";
import type { TFunction } from "i18next";
import React from "react";
import { formatFileSize } from "../../util/fileSize";
import type { EmptyStateConfig } from "../photolist/PhotoListView";

export type DownloadedBytes = NonNullable<LibraryPreparation["download"]>;

type Input = Readonly<{
  preparation: LibraryPreparation;
  folder: string;
  isRefreshing: boolean;
  isStarting: boolean;
  scanAgain: () => void;
  locale: string;
}>;

const ICON = <IconPhoto size={40} />;

export function downloadedLabel(download: DownloadedBytes, locale: string, t: TFunction): string {
  return t("preparation.downloaded", {
    received: formatFileSize(download.received_bytes, locale),
    total: formatFileSize(download.total_bytes, locale),
  });
}

export function isBehindDownload({ scan, download }: LibraryPreparation): boolean {
  return download !== null && scan.current === 0;
}

export function firstScanText({ scan }: LibraryPreparation, t: TFunction): string | null {
  const isFirst = scan.state === "running" && scan.last_finished_job === null;
  if (!isFirst || scan.target <= scan.current) return null;
  return t("preparation.reading.more", { current: scan.current, count: scan.target });
}

function waitingState(download: DownloadedBytes | null, locale: string, t: TFunction): EmptyStateConfig {
  const title = t("preparation.waiting.title");
  if (download === null) {
    return { icon: ICON, title, description: t("preparation.waiting.description") };
  }
  return {
    icon: ICON,
    title,
    description: t("preparation.waiting.downloading"),
    progress: {
      current: download.received_bytes,
      target: download.total_bytes,
      label: downloadedLabel(download, locale, t),
    },
  };
}

function lookingState(t: TFunction): EmptyStateConfig {
  return {
    icon: ICON,
    title: t("preparation.looking.title"),
    description: t("preparation.looking.description"),
  };
}

export function timelinePreparation(input: Input, t: TFunction): EmptyStateConfig | undefined {
  const { preparation, folder, isRefreshing, isStarting, scanAgain, locale } = input;
  const { scan, download } = preparation;
  const tryAgain = { actionLabel: t("preparation.tryagain"), onAction: scanAgain, actionLoading: isStarting };
  if (scan.state === "waiting") return waitingState(download, locale, t);
  if (scan.state === "running") {
    if (isBehindDownload(preparation)) return waitingState(download, locale, t);
    if (scan.target === 0) return lookingState(t);
    return {
      icon: ICON,
      title: t("preparation.reading.title"),
      description: t("preparation.reading.description"),
      progress: {
        current: scan.current,
        target: scan.target,
        label: t("preparation.read", { current: scan.current, count: scan.target }),
      },
    };
  }
  if (preparation.folder_missing) {
    return {
      icon: <IconFolderOff size={40} />,
      title: t("preparation.foldermissing.title"),
      description: t("preparation.foldermissing.description", { folder }),
      ...tryAgain,
    };
  }
  if (scan.last_finished_job !== null && isRefreshing) return lookingState(t);
  if (scan.state === "failed") {
    return {
      icon: <IconAlertTriangle size={40} />,
      title: t("preparation.failed.title"),
      description: t("preparation.failed.description"),
      ...tryAgain,
    };
  }
  return undefined;
}
