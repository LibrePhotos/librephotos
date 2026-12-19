import { describe, expect, it } from "vitest";
import de from "../locales/de/translation.json";
import en from "../locales/en/translation.json";
import fr from "../locales/fr/translation.json";
import { findHardcodedText } from "./hardcoded";
import { appSources, flattenKeys, photoEditorSources } from "./sources";

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const PLACEHOLDER = /\{\{\s*([^,}\s]+)[^}]*\}\}|\$t\(([^)]+)\)/g;

const placeholders = (text: string) => [...text.matchAll(PLACEHOLDER)].map(m => m[1] ?? m[2] ?? "").sort();

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function references(): { literals: Set<string>; patterns: RegExp[] } {
  const literals = new Set<string>();
  const patterns: RegExp[] = [];
  for (const text of [...appSources().map(s => s.text), ...photoEditorSources()]) {
    for (const m of text.matchAll(/(["'])((?:[a-z][A-Za-z0-9]*\.)+[A-Za-z0-9_]+)\1/g)) literals.add(m[2] ?? "");
    for (const m of text.matchAll(/\bt\(\s*(["'])([A-Za-z0-9_]+)\1/g)) literals.add(m[2] ?? "");
    for (const m of text.matchAll(/`((?:[A-Za-z0-9_.]|\$\{[^}]+\})+)`/g)) {
      const parts = (m[1] ?? "").split(/\$\{[^}]+\}/);
      if (parts.length > 1 && parts.join("").includes(".")) patterns.push(new RegExp(`^${parts.map(escapeRegExp).join(".+")}$`));
    }
  }
  return { literals, patterns };
}

const enKeys = new Map(flattenKeys(en));

const TRANSLATIONS = [
  { code: "de", name: "German", address: "German says du", keys: new Map(flattenKeys(de)) },
  { code: "fr", name: "French", address: "French says vous", keys: new Map(flattenKeys(fr)) },
];

describe("desktop translations", () => {
  describe.each(TRANSLATIONS)("$name", ({ code, name, address, keys }) => {
    it("has every English key and no other", () => {
      const missing = [...enKeys.keys()].filter(key => !keys.has(key));
      const extra = [...keys.keys()].filter(key => !enKeys.has(key));
      expect(missing, `Add these keys to src/locales/${code}/translation.json, translated (${address})`).toEqual([]);
      expect(extra, `Delete these keys from src/locales/${code}/translation.json: English no longer has them`).toEqual([]);
    });

    it("keeps the placeholders of the English text", () => {
      const differ = [...enKeys].filter(([key, text]) => keys.has(key) && placeholders(text).join() !== placeholders(keys.get(key) ?? "").join());
      expect(differ.map(([key]) => key), `Use the same {{placeholders}} in the ${name} text as in the English one`).toEqual([]);
    });

    it("a counted text has only its plural forms", () => {
      const counted = new Set([...keys.keys()].filter(key => PLURAL_SUFFIX.test(key)).map(key => key.replace(PLURAL_SUFFIX, "")));
      const bare = [...keys.keys()].filter(key => counted.has(key));
      expect(bare, `Delete these keys from src/locales/${code}: t() with a count always picks the _one/_other forms`).toEqual([]);
    });
  });

  it("a counted text has only its plural forms", () => {
    const counted = new Set([...enKeys.keys()].filter(key => PLURAL_SUFFIX.test(key)).map(key => key.replace(PLURAL_SUFFIX, "")));
    const bare = [...enKeys.keys()].filter(key => counted.has(key));
    expect(bare, "Delete these keys from src/locales/en and the other languages: t() with a count always picks the _one/_other forms").toEqual([]);
  });

  it("every English key is used by the app", () => {
    const { literals, patterns } = references();
    const unused = [...new Set([...enKeys.keys()].map(key => key.replace(PLURAL_SUFFIX, "")))].filter(
      key => !literals.has(key) && !patterns.some(pattern => pattern.test(key)),
    );
    expect(unused, "Use these keys in the app, or delete them from src/locales/en and the other languages").toEqual([]);
  });

  it("the app has no hard-coded text", () => {
    const found = appSources().flatMap(({ path, text }) => findHardcodedText(path, text));
    expect(
      found.map(f => `${f.path}:${f.line} ${f.text}`),
      "Move this text to src/locales/en/translation.json and the other languages and show it with t(key)",
    ).toEqual([]);
  });
});

describe("the hard-coded text check", () => {
  const sample = [
    'const a = <p title="Close">Hello</p>;',
    'const b = <p title={t("viewer.close")} className="big two words">{t("viewer.hello")}</p>;',
    'const c = { label: "Light", value: "light" };',
    'notify("Copied");',
    'throw new Error("the server is gone");',
    'const d = "Something went wrong here";',
    'console.warn("Something went wrong here");',
    'if (kind === "Recycle Bin") void 0;',
    'notify(t("viewer.copied"), "error", { label: "Undo" });',
    'blocks.push({ kind: "row", label: "sharing.days7" });',
    'const f = <kbd className="kbd">O</kbd>;',
    'export const STORED_MARKER = "queued before the update for another account";',
    'const e = <p>{open ? "Open" : null}{" · "}</p>;',
    'export const RANGE_ERROR = "Lower than the lowest value";',
    'const HINT_MARKERS = ["for people and places"];',
    'const p = <Panel closeLabel="Close" />;',
    'const q = <Button tip="Delete" />;',
    'const g = { tip: "Remove" };',
    'function h() { return "Deleted"; }',
    'throw new Error("not found");',
    'function k() { return "image"; }',
    'const m = "re-run the scan (it\'s quick)";',
  ].join("\n");

  it("finds text in JSX, text props, messages and sentences, not keys, classes or logs", () => {
    expect(findHardcodedText("sample.tsx", sample).map(f => `${f.line}:${f.text}`)).toEqual([
      "1:Close",
      "1:Hello",
      "3:Light",
      "4:Copied",
      "5:the server is gone",
      "6:Something went wrong here",
      "9:Undo",
      "13:Open",
      "14:Lower than the lowest value",
      "16:Close",
      "17:Delete",
      "18:Remove",
      "19:Deleted",
      "20:not found",
      "22:re-run the scan (it's quick)",
    ]);
  });
});
