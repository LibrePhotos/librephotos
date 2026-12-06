import type { ErrorReport, SiteSettings, User } from "@librephotos/api-client";

export function mayAskAboutErrorReporting(
  user: Pick<User, "is_superuser"> | undefined,
  settings: Pick<SiteSettings, "error_reporting_asked"> | undefined
): boolean {
  return user?.is_superuser === true && settings?.error_reporting_asked === false;
}

export function hasUnsentReport(reports: readonly Pick<ErrorReport, "sent_at">[] | undefined): boolean {
  return reports?.some(report => report.sent_at === null) ?? false;
}
