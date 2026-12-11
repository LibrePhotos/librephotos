import { describe, expect, it } from "vitest";
import { SELECTION_OFF, nextSelection, rangeAnchor, rangeIds, type Selection, type SelectionEvent } from "./selection";

const run = (events: SelectionEvent[], from: Selection = SELECTION_OFF) => events.reduce(nextSelection, from);
const LIST = ["a", "b", "c", "d", "e"];

describe("library selection", () => {
  it("enters select mode empty and stays open until left", () => {
    const s = run([{ type: "enter" }, { type: "toggle", id: "b" }, { type: "toggle", id: "b" }]);
    expect(s).toEqual({ selecting: true, ids: [], keepOpen: true });
    expect(run([{ type: "clear" }], s)).toBe(SELECTION_OFF);
  });

  it("closes when the last photo picked from a tile's check is unpicked", () => {
    const s = run([{ type: "toggle", id: "b" }]);
    expect(s.selecting).toBe(true);
    expect(run([{ type: "toggle", id: "b" }], s)).toBe(SELECTION_OFF);
  });

  it("adds a range from the photo picked last, in either direction, without duplicates", () => {
    expect(rangeIds(LIST, "b", "d")).toEqual(["b", "c", "d"]);
    expect(rangeIds(LIST, "d", "b")).toEqual(["b", "c", "d"]);
    expect(rangeIds(LIST, undefined, "c")).toEqual(["c"]);
    expect(rangeIds(LIST, "gone", "c")).toEqual(["c"]);
    expect(rangeIds(LIST, "a", "gone")).toEqual([]);
    const s = run([
      { type: "toggle", id: "c" },
      { type: "range", ids: rangeIds(LIST, "c", "e") },
    ]);
    expect(s.ids).toEqual(["c", "d", "e"]);
    expect(rangeAnchor(s)).toBe("e");
  });

  it("selects all and deselects all, staying in select mode", () => {
    const all = run([{ type: "selectAll", ids: LIST }]);
    expect(all.ids).toEqual(LIST);
    expect(run([{ type: "deselectAll" }], all)).toEqual({ selecting: true, ids: [], keepOpen: true });
  });

  it("keeps the selection by id when the list changes, dropping photos that left it", () => {
    const s = run([
      { type: "toggle", id: "b" },
      { type: "toggle", id: "d" },
    ]);
    const same = nextSelection(s, { type: "listChanged", ids: new Set(["d", "b", "x"]) });
    expect(same).toBe(s);
    expect(nextSelection(s, { type: "listChanged", ids: new Set(["d"]) }).ids).toEqual(["d"]);
    expect(nextSelection(s, { type: "listChanged", ids: new Set() })).toBe(SELECTION_OFF);
    const open = run([{ type: "enter" }, { type: "toggle", id: "b" }]);
    expect(nextSelection(open, { type: "listChanged", ids: new Set() })).toEqual({ selecting: true, ids: [], keepOpen: true });
  });

  it("narrows to the photos that failed", () => {
    const s = run([
      { type: "selectAll", ids: LIST },
      { type: "only", ids: ["c", "c", "a"] },
    ]);
    expect(s).toEqual({ selecting: true, ids: ["c", "a"], keepOpen: true });
  });
});
