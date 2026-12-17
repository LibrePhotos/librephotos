import { describe, expect, it } from "vitest";
import { localizeRelease, whatsNewLanguage } from "./localizeRelease";
import { withHighlights } from "./selectUnseen";
import { highlight, inGerman, release } from "./whatsNewFixture.test-utils";

const english = release(
  "1.4.0",
  "2026-10-17T12:00:00.000Z",
  [highlight("edits")],
  ["1.4.0"],
  [highlight("rescan", "admin")]
);
const translated = inGerman(english);

describe("whatsNewLanguage", () => {
  it("takes the base language of the UI locale, English when there is no translation", () => {
    expect(
      ["de", "de-DE", "de_AT", "fr", "fr-CA", "fr_CA", "FR", "en", "pt-BR", "zh-Hans", ""].map(whatsNewLanguage)
    ).toEqual(["de", "de", "de", "fr", "fr", "fr", "fr", "en", "en", "en", "en"]);
  });
});

describe("localizeRelease", () => {
  it("shows the translation, with links to the docs in that language", () => {
    const shown = localizeRelease(
      { ...translated, highlights: [{ ...highlight("edits"), open_in_app: "/edit" }] },
      "de"
    );
    expect(shown.lang).toBe("de");
    expect(shown.title).toBe("1.4.0: Etwas Neues");
    expect(shown.summary).toBe("Was 1.4.0 bringt.");
    expect(shown.highlights).toEqual([
      {
        id: "edits",
        audience: "all",
        title: "Titel von edits",
        body: "Text von edits.",
        learn_more: "https://docs.librephotos.com/de/docs/edits",
        open_in_app: "/edit",
      },
    ]);
    expect(shown.after_update.map(step => [step.title, step.audience])).toEqual([["Titel von rescan", "admin"]]);
  });

  it("keeps a translated release translated after the admin-only items are left out", () => {
    const [forUser] = withHighlights([translated], false);
    const shown = localizeRelease(forUser ?? translated, "de");
    expect(shown.lang).toBe("de");
    expect(shown.highlights.map(item => item.title)).toEqual(["Titel von edits"]);
    expect(shown.after_update).toEqual([]);
  });

  it("stays English without a translation in that language, or for English", () => {
    expect(localizeRelease(translated, "fr")).toEqual({ ...translated, lang: "en" });
    expect(localizeRelease(translated, "en")).toEqual({ ...translated, lang: "en" });
    expect(localizeRelease(english, "de")).toEqual({ ...english, lang: "en" });
  });

  it("stays English when the translation misses an item", () => {
    const partial = { ...translated, highlights: [...translated.highlights, highlight("new-one")] };
    expect(localizeRelease(partial, "de")).toEqual({ ...partial, lang: "en" });
  });
});
