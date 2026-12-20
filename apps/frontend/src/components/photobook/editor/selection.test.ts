import type { PhotoBookDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { emptyDocument } from "../document/pages";
import { editTextSelection, repositionSelection, selectItems, showSpread, START, validSelection } from "./selection";

const text = (id: string) => ({
  id,
  kind: "text" as const,
  x: 0,
  y: 0,
  w: 10,
  h: 10,
  text: "",
  font: "sans" as const,
  size: 12,
  colour: "#000000",
  align: "left" as const,
  bold: false,
  italic: false,
});

const document: PhotoBookDocument = {
  ...emptyDocument(),
  pages: [
    { id: "a", background: "#ffffff", items: [text("t1")] },
    { id: "b", background: "#ffffff", items: [] },
    { id: "c", background: "#ffffff", items: [text("t2")] },
  ],
};

describe("book selection", () => {
  it("selects items on their spread and toggles them", () => {
    const one = selectItems(document, START, ["t2"]);
    expect(one).toEqual({ spread: 1, items: ["t2"], editing: null, reposition: null });
    expect(selectItems(document, one, ["t1"], "toggle").items).toEqual(["t2", "t1"]);
    expect(selectItems(document, one, ["t2"], "toggle").items).toEqual([]);
  });

  it("drops what no longer exists and keeps the spread in range", () => {
    const stale = { spread: 9, items: ["t1", "gone"], editing: "gone", reposition: "t1" };
    expect(validSelection(document, stale)).toEqual({ spread: 1, items: ["t1"], editing: null, reposition: null });
    const fine = editTextSelection(showSpread(START, 1), "t2");
    expect(validSelection(document, fine)).toBe(fine);
    expect(repositionSelection(fine, null)).toMatchObject({ editing: null, reposition: null, items: ["t2"] });
  });
});
