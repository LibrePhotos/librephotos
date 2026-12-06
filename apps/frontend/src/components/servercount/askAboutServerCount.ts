import type { SiteSettings, User } from "@librephotos/api-client";

export function mayAskAboutServerCount(
  user: Pick<User, "is_superuser"> | undefined,
  settings: Pick<SiteSettings, "update_check" | "update_check_count_asked" | "update_check_count_locked"> | undefined
): boolean {
  return (
    user?.is_superuser === true &&
    settings?.update_check === true &&
    settings.update_check_count_asked === false &&
    settings.update_check_count_locked === false
  );
}
