import { describe, expect, it } from "vitest";
import { ancestorsOf, pathPrefixes, subtreeIds } from "./tagTree";

const tags = [
  { id: 1, name: "Travel", parent: null },
  { id: 2, name: "Italy", parent: 1 },
  { id: 3, name: "Rome", parent: 2 },
  { id: 4, name: "Family", parent: null },
  { id: 5, name: "Loop A", parent: 6 },
  { id: 6, name: "Loop B", parent: 5 },
];

describe("tagTree", () => {
  it("names the path above a tag, top level first", () => {
    expect(ancestorsOf(tags, 3)).toEqual([
      { id: 1, name: "Travel" },
      { id: 2, name: "Italy" },
    ]);
    const prefix = pathPrefixes(tags);
    expect(prefix(3)).toBe("Travel › Italy › ");
    expect(prefix(4)).toBe("");
  });

  it("finds a tag and every tag inside it", () => {
    expect([...subtreeIds(tags, 1)].sort()).toEqual([1, 2, 3]);
    expect([...subtreeIds(tags, 3)]).toEqual([3]);
  });

  it("stops on a cycle a stale list could show", () => {
    expect(ancestorsOf(tags, 5)).toEqual([{ id: 6, name: "Loop B" }]);
    expect([...subtreeIds(tags, 5)].sort()).toEqual([5, 6]);
  });
});
