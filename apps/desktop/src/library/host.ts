import { t } from "../i18n";

export function hostOf(url: string | null): string {
  if (!url) return t("productName");
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
