import { describe, expect, it } from "vitest";
import { createdName, createValue, exactTag, pickerTags, tagPickerFilter } from "./tagPicker";

const tags = [
  { id: 1, name: "Travel", parent: null },
  { id: 2, name: "Italy", parent: 1 },
  { id: 3, name: "Rome", parent: 2 },
  { id: 4, name: "Golden hour", parent: null },
  { id: 5, name: "Venice", parent: 2 },
  { id: 6, name: "beach", parent: null },
  { id: 7, name: "Alberta beach", parent: null },
  { id: 8, name: "Beachcomber", parent: null },
];

const entries = pickerTags(tags, "name");
const items = entries.map(({ value, label }) => ({ value, label }));
const filter = (search: string, options = items, limit = Infinity) =>
  tagPickerFilter(entries)({ options, search, limit }).flatMap(item => ("label" in item ? [item.label] : []));

describe("tag pickers", () => {
  it("sort by the whole path, so a tag sits under its parent", () => {
    expect(entries.map(entry => entry.label)).toEqual([
      "Alberta beach",
      "beach",
      "Beachcomber",
      "Golden hour",
      "Travel",
      "Travel › Italy",
      "Travel › Italy › Rome",
      "Travel › Italy › Venice",
    ]);
  });

  it("match any step of the path", () => {
    expect(filter("trav")).toEqual(["Travel", "Travel › Italy", "Travel › Italy › Rome", "Travel › Italy › Venice"]);
  });

  it("put the exact name first, then names starting with the text, then names and paths holding it", () => {
    expect(filter("beach")).toEqual(["beach", "Beachcomber", "Alberta beach"]);
    expect(filter("ital")).toEqual(["Travel › Italy", "Travel › Italy › Rome", "Travel › Italy › Venice"]);
  });

  it("keep the Create row last, past the limit", () => {
    const withCreate = [...items, { value: createValue("bea"), label: "Create bea" }];
    expect(filter("bea", withCreate, 2)).toEqual(["beach", "Beachcomber", "Create bea"]);
  });

  it("offer everything when nothing is typed", () => {
    expect(filter("")).toHaveLength(tags.length);
  });

  it("find a tag by its exact name in any case, and read a Create value back", () => {
    expect(exactTag(entries, " ROME ")?.tag.id).toBe(3);
    expect(exactTag(entries, "Rom")).toBeUndefined();
    expect(createdName(createValue("Colosseum"))).toBe("Colosseum");
    expect(createdName("Rome")).toBeUndefined();
  });
});
