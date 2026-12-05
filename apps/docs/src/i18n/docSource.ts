const ENGLISH_ONLY_PREFIX = "development/";

export function isTranslatedSource(source: string): boolean {
  return source.startsWith("@site/i18n/");
}

export function isEnglishOnlyDoc(id: string): boolean {
  return id.startsWith(ENGLISH_ONLY_PREFIX);
}
