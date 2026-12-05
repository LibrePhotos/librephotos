export function listWords(words: readonly string[], language: string): string {
  try {
    return new Intl.ListFormat(language, { type: "conjunction" }).format(words);
  } catch {
    return new Intl.ListFormat("en", { type: "conjunction" }).format(words);
  }
}
