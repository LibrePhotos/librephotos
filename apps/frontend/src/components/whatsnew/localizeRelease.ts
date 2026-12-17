import type { WhatsNewHighlight, WhatsNewRelease, WhatsNewTranslation } from "./whatsNewReleases";

const WHATS_NEW_LANGUAGES = ["de", "fr"] as const;
export type WhatsNewLanguage = "en" | (typeof WHATS_NEW_LANGUAGES)[number];

export type LocalizedRelease = WhatsNewRelease & Readonly<{ lang: WhatsNewLanguage }>;

export function whatsNewLanguage(locale: string): WhatsNewLanguage {
  const base = locale.split(/[-_]/)[0]?.toLowerCase();
  return WHATS_NEW_LANGUAGES.find(language => language === base) ?? "en";
}

function translateItems(
  items: readonly WhatsNewHighlight[],
  texts: WhatsNewTranslation["highlights"]
): WhatsNewHighlight[] | null {
  const byId = new Map(texts.map(text => [text.id, text]));
  const translated: WhatsNewHighlight[] = [];
  for (const item of items) {
    const text = byId.get(item.id);
    if (!text) return null;
    translated.push({ ...item, title: text.title, body: text.body, learn_more: text.learn_more });
  }
  return translated;
}

export function localizeRelease(release: WhatsNewRelease, language: WhatsNewLanguage): LocalizedRelease {
  const text = language === "en" ? undefined : release.translations?.[language];
  const highlights = text ? translateItems(release.highlights, text.highlights) : null;
  const afterUpdate = text ? translateItems(release.after_update, text.after_update) : null;
  if (!text || !highlights || !afterUpdate) return { ...release, lang: "en" };
  return {
    ...release,
    title: text.title,
    summary: text.summary,
    highlights,
    after_update: afterUpdate,
    lang: language,
  };
}
