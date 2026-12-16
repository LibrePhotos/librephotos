import type { DesktopApp } from "@librephotos/api-client";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { wayToOpen } from "../common/backendStatusCopy";
import { dropClosedPage, keepClosedPage } from "./closedPage";

export function useClosedPage(app: Pick<DesktopApp, "available" | "opens_with"> | undefined): void {
  const { t } = useTranslation();
  const available = app?.available;
  const tab = t("backendStatus.closed.tab");
  const title = t("backendStatus.closed.title");
  const text = t(`backendStatus.closed.text.${wayToOpen(app?.opens_with ?? null)}`);
  const language = useFormatLocale();

  useEffect(() => {
    if (available === undefined) return;
    const kept = available ? keepClosedPage({ language, tab, title, text }) : dropClosedPage();
    kept.catch(() => {});
  }, [available, language, tab, title, text]);
}
