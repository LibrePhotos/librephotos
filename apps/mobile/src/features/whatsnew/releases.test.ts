import { User } from "@librephotos/api-client";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";
import {
  localizeRelease,
  parseReleases,
  promptMayShow,
  releasesForMenu,
  selectUnseen,
  whatsNewLanguage,
  WHATS_NEW_RELEASES,
  type WhatsNewRelease,
} from "./releases";

function release(version: string, date: string, audience: "all" | "admin" = "all"): WhatsNewRelease {
  return {
    release: version,
    versions: [version],
    date,
    title: `LibrePhotos ${version}`,
    summary: "",
    url: `https://docs.librephotos.com/blog/${version}`,
    highlights: [{ id: `${version}-h`, audience, title: "New", body: "Body", learn_more: "https://docs.librephotos.com" }],
    after_update: [],
  };
}

const RELEASES = [
  release("1.3.0", "2026-03-01T00:00:00Z"),
  release("1.2.0", "2026-02-01T00:00:00Z", "admin"),
  release("1.1.0", "2026-01-01T00:00:00Z"),
];

const viewer = { runningTag: "1.3.0", lastSeenRelease: "1.1.0", dateJoined: "2025-01-01T00:00:00Z", isAdmin: false };

describe("selectUnseen", () => {
  it("shows the releases since the one last seen, leaving out admin-only ones", () => {
    const decision = selectUnseen(RELEASES, viewer);
    expect(decision).toEqual({ kind: "show", tag: "1.3.0", releases: [RELEASES[0]] });
  });

  it("shows admin highlights to an admin", () => {
    const decision = selectUnseen(RELEASES, { ...viewer, isAdmin: true });
    expect(decision.kind === "show" && decision.releases.map((r) => r.release)).toEqual(["1.3.0", "1.2.0"]);
  });

  it("only marks the release seen when nothing in it is for this user", () => {
    expect(selectUnseen(RELEASES, { ...viewer, runningTag: "1.2.0" })).toEqual({ kind: "markSeen", tag: "1.2.0" });
  });

  it("shows nothing for an unknown build or a release already seen", () => {
    expect(selectUnseen(RELEASES, { ...viewer, runningTag: "dev" })).toEqual({ kind: "nothing" });
    expect(selectUnseen(RELEASES, { ...viewer, lastSeenRelease: "1.3.0" })).toEqual({ kind: "nothing" });
  });

  it("marks the running release seen for someone who joined after it", () => {
    expect(selectUnseen(RELEASES, { ...viewer, lastSeenRelease: "", dateJoined: "2026-04-01T00:00:00Z" })).toEqual({
      kind: "markSeen",
      tag: "1.3.0",
    });
  });

  it("lists the running release and the ones before it for the account screen", () => {
    expect(releasesForMenu(RELEASES, "1.2.0", false).map((r) => r.release)).toEqual(["1.1.0"]);
    expect(releasesForMenu(RELEASES, "", true).map((r) => r.release)).toEqual(["1.3.0", "1.2.0", "1.1.0"]);
  });
});

describe("promptMayShow", () => {
  const user = User.parse(SELF_USER);
  it("needs the switch on, a remembered release and a real build", () => {
    const me = { ...user, show_whats_new: true, last_seen_release: "1.1.0" };
    expect(promptMayShow(me, "1.3.0", true)).toBe(true);
    expect(promptMayShow(me, "1.3.0", false)).toBe(false);
    expect(promptMayShow(me, "dev", true)).toBe(false);
    expect(promptMayShow({ ...me, show_whats_new: false }, "1.3.0", true)).toBe(false);
    expect(promptMayShow({ ...me, last_seen_release: undefined }, "1.3.0", true)).toBe(false);
  });
});

it("bundles the web app's release list", () => {
  expect(WHATS_NEW_RELEASES.length).toBeGreaterThan(0);
});

it("falls back to no releases when the release list changes shape", () => {
  expect(parseReleases({ releases: [{ release: "2026w50" }] })).toEqual([]);
  expect(parseReleases(null)).toEqual([]);
  expect(parseReleases({ releases: [release("2026w50", "2026-12-10")] })).toHaveLength(1);
});

function inFrench(base: WhatsNewRelease): WhatsNewRelease {
  const items = base.highlights.map((item) => ({
    id: item.id,
    title: "Nouveau",
    body: "Texte",
    learn_more: "https://docs.librephotos.com/fr/docs",
  }));
  return { ...base, translations: { fr: { title: `LibrePhotos ${base.release} en français`, summary: "Résumé", highlights: items, after_update: [] } } };
}

describe("whatsNewLanguage", () => {
  it("takes the base language of the app language, English when there is no translation", () => {
    expect(["de", "de-DE", "fr", "fr_CA", "en", "pt_BR", "zh_Hans"].map(whatsNewLanguage)).toEqual(["de", "de", "fr", "fr", "en", "en", "en"]);
  });
});

describe("localizeRelease", () => {
  const french = inFrench(release("1.3.0", "2026-03-01T00:00:00Z"));

  it("shows the translation with links to the docs in that language", () => {
    const shown = localizeRelease(french, "fr");
    expect(shown.lang).toBe("fr");
    expect(shown.title).toBe("LibrePhotos 1.3.0 en français");
    expect(shown.highlights).toEqual([
      { id: "1.3.0-h", audience: "all", title: "Nouveau", body: "Texte", learn_more: "https://docs.librephotos.com/fr/docs" },
    ]);
  });

  it("stays English without a full translation in that language", () => {
    expect(localizeRelease(french, "de")).toEqual({ ...french, lang: "en" });
    expect(localizeRelease(french, "en")).toEqual({ ...french, lang: "en" });
    const partial = { ...french, highlights: [...french.highlights, { id: "other", audience: "all" as const, title: "New", body: "Body", learn_more: "https://docs.librephotos.com" }] };
    expect(localizeRelease(partial, "fr")).toEqual({ ...partial, lang: "en" });
  });

  it("has every bundled release with something to show in German and French", () => {
    for (const bundled of WHATS_NEW_RELEASES.filter((item) => item.highlights.length + item.after_update.length > 0)) {
      expect(localizeRelease(bundled, "de").lang).toBe("de");
      expect(localizeRelease(bundled, "fr").lang).toBe("fr");
    }
  });
});
