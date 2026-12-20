import { describe, expect, it } from "vitest";
import { autosaveReducer, initialAutosave, statusOf } from "../../videoeditor/persistence/autosaveState";
import { textDiscard, textDraftChange, textDraftDirty, textEnding } from "../canvas/textDraft";
import { addTextItem } from "../document/items";
import { emptyDocument } from "../document/pages";
import { findItem } from "../document/query";
import { createDrafts } from "./drafts";
import { fitOnlyEdit } from "./fitBaseline";

describe("open drafts", () => {
  it("settles every open draft once and forgets it", () => {
    const drafts = createDrafts();
    const settled: string[] = [];
    drafts.register({ dirty: () => true, settle: () => settled.push("text") });
    const forget = drafts.register({ dirty: () => false, settle: () => settled.push("crop") });
    forget();
    expect(drafts.dirty()).toBe(true);
    drafts.settle();
    drafts.settle();
    expect(settled).toEqual(["text"]);
    expect(drafts.dirty()).toBe(false);
  });

  it("drops what can be dropped on undo and settles the rest", () => {
    const drafts = createDrafts();
    const done: string[] = [];
    drafts.register({ dirty: () => true, settle: () => done.push("slider") });
    drafts.register({ dirty: () => false, settle: () => done.push("clean") });
    expect(drafts.discard()).toBe(false);
    expect(done).toEqual(["slider"]);
    drafts.register({ dirty: () => true, settle: () => done.push("crop"), discard: () => true });
    expect(drafts.discard()).toBe(true);
    expect(done).toEqual(["slider"]);
    expect(drafts.discard()).toBe(false);
  });

  it("is clean when every draft is clean", () => {
    const drafts = createDrafts();
    drafts.register({ dirty: () => false, settle: () => undefined });
    expect(drafts.dirty()).toBe(false);
  });
});

describe("text draft", () => {
  const base = emptyDocument("square-21");
  const pageId = base.pages[0]?.id ?? "";
  const { document, ids } = addTextItem(base, pageId, { text: "Hello" });
  const id = ids[0] ?? "";

  it("writes a changed text into the document", () => {
    const change = textDraftChange(id, "Hello world", "Hello", false);
    const item = change === null ? null : findItem(change(document), id)?.item;
    expect(item?.kind === "text" ? item.text : null).toBe("Hello world");
  });

  it("does nothing for an unchanged text", () => {
    expect(textDraftChange(id, "Hello", "Hello", true)).toBeNull();
  });

  it("removes an emptied text only when the edit ends", () => {
    expect(textDraftChange(id, "  ", "Hello", false)).toBeNull();
    const change = textDraftChange(id, "", "Hello", true);
    expect(change === null ? "kept" : findItem(change(document), id)).toBeNull();
  });

  it("counts only a typed, unstored text as unsaved", () => {
    expect(textDraftDirty("Hello", "Hello")).toBe(false);
    expect(textDraftDirty("", "")).toBe(false);
    expect(textDraftDirty("Hello!", "Hello")).toBe(true);
  });
});

describe("ending a text edit", () => {
  it("takes a new text back without a step when it is left empty and nothing else changed", () => {
    expect(textEnding("", "", true, true)).toBe("takeBack");
    expect(textEnding(" ", "", true, false)).toBe("remove");
    expect(textEnding("", "Hello", false, true)).toBe("remove");
    expect(textEnding("Hello", "Hello", false, true)).toBe("keep");
    expect(textEnding("Hi", "", true, true)).toBe("write");
  });

  it("lets undo drop a changed draft, and pass to history otherwise", () => {
    expect(textDiscard("", "Hello", false, true)).toBe("drop");
    expect(textDiscard("Hello", "Hello", false, true)).toBe("pass");
    expect(textDiscard("Hi", "", true, true)).toBe("pass");
    expect(textDiscard("Hi", "", true, false)).toBe("remove");
  });
});

describe("font fit on open", () => {
  const opened = initialAutosave(4);
  it("treats the fit as the stored book when it is the only change", () => {
    const fitted = autosaveReducer(opened, { type: "edited" });
    expect(fitOnlyEdit(fitted)).toBe(true);
    const adopted = autosaveReducer(fitted, { type: "reloaded", version: fitted.base });
    expect(statusOf(adopted)).toBe("saved");
    expect(adopted.base).toBe(4);
  });

  it("leaves a real edit or a save in flight alone", () => {
    const twice = autosaveReducer(autosaveReducer(opened, { type: "edited" }), { type: "edited" });
    expect(fitOnlyEdit(twice)).toBe(false);
    expect(fitOnlyEdit(autosaveReducer(twice, { type: "sent" }))).toBe(false);
    expect(fitOnlyEdit(opened)).toBe(false);
  });
});
