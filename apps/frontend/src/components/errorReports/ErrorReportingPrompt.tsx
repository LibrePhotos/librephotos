import React, { lazy, Suspense } from "react";
import { useErrorReportsQuery } from "../../api_client/errorReports";
import { useGetSettingsQuery } from "../../api_client/settings/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { usePromptTurn } from "../prompts/promptQueue";
import { hasUnsentReport, mayAskAboutErrorReporting } from "./askAboutErrorReporting";

// Loads on first use, so the app's first chunk does not carry it.
const ErrorReportingPromptModal = lazy(async () => ({
  default: (await import("./ErrorReportingPromptModal")).ErrorReportingPromptModal,
}));

export function ErrorReportingPrompt() {
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { data: settings } = useGetSettingsQuery();
  const mayAsk = mayAskAboutErrorReporting(user, settings);
  const { data: reports } = useErrorReportsQuery({ enabled: mayAsk });
  const show = usePromptTurn("errorReporting", mayAsk && hasUnsentReport(reports));
  if (!settings || !show) return null;
  return (
    <Suspense fallback={null}>
      <ErrorReportingPromptModal settings={settings} />
    </Suspense>
  );
}
