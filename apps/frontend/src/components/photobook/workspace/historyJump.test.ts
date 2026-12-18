import { describe, expect, it } from "vitest";
import { addTextItem } from "../document/items";
import { addPage, emptyDocument } from "../document/pages";
import { changedSpread } from "./historyJump";

describe("redo goes to the change", () => {
  const base = [1, 2, 3, 4, 5].reduce(
    document => addPage(document, document.pages.length).document,
    emptyDocument("square-21")
  );

  it("finds the spread of the first changed page", () => {
    const pageId = base.pages[4]?.id ?? "";
    const changed = addTextItem(base, pageId, { text: "Hi" }).document;
    expect(changedSpread(base, changed)).toBe(2);
    expect(changedSpread(base, base)).toBeNull();
  });

  it("points at the end when pages were removed there", () => {
    const shorter = { ...base, pages: base.pages.slice(0, 4) };
    expect(changedSpread(base, shorter)).toBe(2);
  });
});
