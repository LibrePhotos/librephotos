import { describe, expect, it } from "vitest";
import { nameFor, pickerList, pickerTags, sameName } from "./tagPickerRules";

const tags = [
  { id: 1, name: "Travel", parent: null },
  { id: 2, name: "Italy", parent: 1 },
  { id: 3, name: "Rome", parent: 2 },
  { id: 4, name: "Golden hour", parent: null },
  { id: 5, name: "Venice", parent: 2 },
  { id: 6, name: "beach", parent: null },
  { id: 7, name: "Alberta beach", parent: null },
  { id: 8, name: "Beachcomber", parent: null },
  { id: 9, name: "Family", parent: null },
  { id: 10, name: "family", parent: null },
  { id: 11, name: "Bär", parent: null },
];

const entries = pickerTags(tags, "name");
const labels = (typed: string, taken: string[] = []) =>
  pickerList(entries, typed, { taken, creates: true, limit: 20 }).rows.map(row =>
    row.kind === "create" ? `+${row.name}` : row.entry.label
  );

describe("tag picker rules", () => {
  it("sort by the whole path, so a tag sits under its parent", () => {
    expect(entries.map(entry => entry.label).slice(0, 5)).toEqual([
      "Alberta beach",
      "Bär",
      "beach",
      "Beachcomber",
      "Family",
    ]);
  });

  it("match any step of the path", () => {
    expect(labels("trav")).toEqual([
      "Travel",
      "Travel › Italy",
      "Travel › Italy › Rome",
      "Travel › Italy › Venice",
      "+trav",
    ]);
  });

  it("put the exact name first, then names starting with the text, then names and paths holding it", () => {
    expect(labels("beach")).toEqual(["beach", "Beachcomber", "Alberta beach"]);
    expect(labels("ital")).toEqual(["Travel › Italy", "Travel › Italy › Rome", "Travel › Italy › Venice", "+ital"]);
  });

  it("prefer the tag spelled as typed among names that differ only by case", () => {
    expect(labels("family")).toEqual(["family", "Family"]);
    expect(pickerList(entries, "Family", { taken: [], creates: true }).best).toBe(0);
    expect(labels("Family")[0]).toBe("Family");
  });

  it("compare names ignoring case but keeping accents", () => {
    expect(sameName("ROME ", "rome")).toBe(true);
    expect(sameName("Bar", "Bär")).toBe(false);
    expect(nameFor(entries, " BEACH ")).toBe("beach");
    expect(nameFor(entries, "Bar")).toBe("Bar");
    expect(nameFor(entries, "family")).toBe("family");
  });

  it("highlight nothing when the tag typed exactly is already there", () => {
    const list = pickerList(entries, "Rome", { taken: ["Rome"], creates: true });
    expect(list.best).toBeNull();
    expect(list.rows.some(row => row.kind === "create")).toBe(false);
  });

  it("offer no Create row where creating is off", () => {
    expect(pickerList(entries, "Lisbon", { taken: [], creates: false }).rows).toEqual([]);
  });
});
