import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

export type Localized<T> = { en: T } & Partial<Record<string, T>>;

export function useLocalized<T>(variants: Localized<T>): T {
  const { i18n } = useDocusaurusContext();
  return variants[i18n.currentLocale] ?? variants.en;
}
