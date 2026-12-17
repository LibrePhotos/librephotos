import { z } from "zod";
import type { User } from "@librephotos/api-client";
import data from "../../../../frontend/src/components/whatsnew/releases.json";

const Highlight = z.object({
  id: z.string(),
  audience: z.enum(["all", "admin"]),
  title: z.string(),
  body: z.string(),
  learn_more: z.string(),
  open_in_app: z.string().optional(),
});

const ItemText = z.object({ id: z.string(), title: z.string(), body: z.string(), learn_more: z.string() });

const TranslationSchema = z.object({
  title: z.string(),
  summary: z.string(),
  highlights: ItemText.array(),
  after_update: ItemText.array(),
});
type Translation = z.infer<typeof TranslationSchema>;

const Release = z.object({
  release: z.string(),
  versions: z.string().array(),
  date: z.string(),
  title: z.string(),
  summary: z.string(),
  url: z.string(),
  highlights: Highlight.array(),
  after_update: Highlight.array(),
  translations: z.object({ de: TranslationSchema.optional(), fr: TranslationSchema.optional() }).optional(),
});
export type WhatsNewRelease = z.infer<typeof Release>;
type Item = z.infer<typeof Highlight>;

const WHATS_NEW_LANGUAGES = ["de", "fr"] as const;
export type WhatsNewLanguage = "en" | (typeof WHATS_NEW_LANGUAGES)[number];
type LocalizedRelease = WhatsNewRelease & Readonly<{ lang: WhatsNewLanguage }>;

export function whatsNewLanguage(locale: string): WhatsNewLanguage {
  const base = locale.split(/[-_]/)[0]?.toLowerCase();
  return WHATS_NEW_LANGUAGES.find((language) => language === base) ?? "en";
}

function translateItems(items: readonly Item[], texts: Translation["highlights"]): Item[] | null {
  const byId = new Map(texts.map((text) => [text.id, text]));
  const translated: Item[] = [];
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
  return { ...release, title: text.title, summary: text.summary, highlights, after_update: afterUpdate, lang: language };
}

export const WhatsNewData = z.object({ releases: Release.array() });

export function parseReleases(raw: unknown): readonly WhatsNewRelease[] {
  const parsed = WhatsNewData.safeParse(raw);
  return parsed.success ? parsed.data.releases : [];
}

export const WHATS_NEW_RELEASES: readonly WhatsNewRelease[] = parseReleases(data);

export const MAX_SHOWN_RELEASES = 3;

export type WhatsNewViewer = Readonly<{
  runningTag: string;
  lastSeenRelease: string;
  dateJoined: string;
  isAdmin: boolean;
}>;

export type WhatsNewDecision =
  | { kind: "nothing" }
  | { kind: "markSeen"; tag: string }
  | { kind: "show"; tag: string; releases: readonly WhatsNewRelease[] };

const NOTHING: WhatsNewDecision = { kind: "nothing" };

function releaseIndex(releases: readonly WhatsNewRelease[], tag: string): number {
  return tag ? releases.findIndex((release) => release.versions.includes(tag)) : -1;
}

export function withHighlights(releases: readonly WhatsNewRelease[], isAdmin: boolean): WhatsNewRelease[] {
  const forEveryone = (item: Readonly<{ audience: string }>) => item.audience === "all";
  return releases
    .map((release) =>
      isAdmin
        ? release
        : { ...release, highlights: release.highlights.filter(forEveryone), after_update: release.after_update.filter(forEveryone) }
    )
    .filter((release) => release.highlights.length > 0 || release.after_update.length > 0);
}

function unseenReleases(
  releases: readonly WhatsNewRelease[],
  running: number,
  viewer: WhatsNewViewer
): readonly WhatsNewRelease[] | null {
  if (viewer.lastSeenRelease) {
    const seen = releaseIndex(releases, viewer.lastSeenRelease);
    if (seen !== -1 && seen <= running) return null;
    return releases.slice(running, seen === -1 ? undefined : seen);
  }
  const joined = Date.parse(viewer.dateJoined);
  const published = Date.parse(releases[running]?.date ?? "");
  if (joined > published) return [];
  return releases.slice(running, running + 1);
}

export function selectUnseen(releases: readonly WhatsNewRelease[], viewer: WhatsNewViewer): WhatsNewDecision {
  const tag = viewer.runningTag;
  const running = releaseIndex(releases, tag);
  if (running === -1 || tag === viewer.lastSeenRelease) return NOTHING;
  const unseen = unseenReleases(releases, running, viewer);
  if (unseen === null) return NOTHING;
  const shown = withHighlights(unseen, viewer.isAdmin).slice(0, MAX_SHOWN_RELEASES);
  return shown.length > 0 ? { kind: "show", tag, releases: shown } : { kind: "markSeen", tag };
}

export function releasesForMenu(releases: readonly WhatsNewRelease[], runningTag: string, isAdmin: boolean): WhatsNewRelease[] {
  const running = Math.max(releaseIndex(releases, runningTag), 0);
  return withHighlights(releases.slice(running), isAdmin).slice(0, MAX_SHOWN_RELEASES);
}

export function promptMayShow(user: User | undefined, runningTag: string | undefined, enabled: boolean | undefined): boolean {
  if (!user || !runningTag || runningTag === "dev" || enabled !== true) return false;
  return user.show_whats_new === true && user.last_seen_release !== undefined && user.last_seen_release !== runningTag;
}
