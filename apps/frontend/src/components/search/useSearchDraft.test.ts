import { describe, expect, it } from "vitest";
import { draftReducer, shownSearchTerm, type DraftState } from "./useSearchDraft";

const draft: DraftState = { text: "berlin wall", term: "berlin", awaited: 0 };
const leaving = draftReducer(draft, { type: "leave", turn: 11 });

describe("draftReducer", () => {
  it("keeps what is typed while the field's own navigation arrives", () => {
    const typed = draftReducer(leaving, { type: "type", text: "lisbon tram" });
    expect(draftReducer(typed, { type: "arrive", term: "lisbon", turn: 11 })).toEqual({
      text: "lisbon tram",
      term: "lisbon",
      awaited: 0,
    });
  });

  it("shows the term of a page the field did not open", () => {
    expect(draftReducer(draft, { type: "arrive", term: "lisbon", turn: 0 })).toEqual({
      text: "lisbon",
      term: "lisbon",
      awaited: 0,
    });
    expect(draftReducer(draft, { type: "arrive", term: "", turn: 0 }).text).toBe("");
  });

  it("shows the term again when Back or Forward returns to a page the field opened", () => {
    const arrived = draftReducer(leaving, { type: "arrive", term: "lisbon", turn: 11 });
    const back = draftReducer(arrived, { type: "arrive", term: "berlin", turn: 0 });
    expect(back.text).toBe("berlin");
    expect(draftReducer(back, { type: "arrive", term: "lisbon", turn: 11 }).text).toBe("lisbon");
  });

  it("waits no longer for a navigation another one replaced", () => {
    const replaced = draftReducer(leaving, { type: "arrive", term: "porto", turn: 0 });
    expect(draftReducer(replaced, { type: "arrive", term: "lisbon", turn: 11 }).text).toBe("lisbon");
  });

  it("keeps the text while the page changes but its term does not", () => {
    expect(draftReducer(draft, { type: "arrive", term: "berlin", turn: 0 })).toEqual(draft);
  });
});

describe("shownSearchTerm", () => {
  it.each([
    ["/search/berlin", "berlin"],
    ["/search/caf%C3%A9%20%26%20bar", "café & bar"],
    ["/search/100%25%20%23a%2Fb%3F", "100% #a/b?"],
    ["/search/100%", "100%"],
    ["/search/", ""],
    ["/search", ""],
    ["/album/user/5", ""],
  ])("reads %s", (pathname, term) => {
    expect(shownSearchTerm(pathname)).toBe(term);
  });
});
