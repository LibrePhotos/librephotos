export const ENGLISH_PAGES: Partial<Record<string, readonly string[]>> = {
  de: ["blog", "viewer", "use-cases", "roadmap", "markdown-page"],
};

export function isEnglishPage(locale: string, pathInLocale: string): boolean {
  const path = pathInLocale.replace(/^\/+/, "");
  return (ENGLISH_PAGES[locale] ?? []).some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}
