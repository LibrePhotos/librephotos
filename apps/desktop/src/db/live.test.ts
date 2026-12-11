import { describe, expect, it, vi } from "vitest";

vi.mock("./database", () => ({ hub: { watch: () => () => undefined } }));

import { remember, type LiveCache } from "./live";

describe("remember", () => {
  it("keeps only the newest keys when it holds a limit", () => {
    const cache: LiveCache<number> = new Map();
    remember(cache, 2, "a", 1, 1);
    remember(cache, 2, "b", 2, 2);
    remember(cache, 2, "a", 3, 3);
    remember(cache, 2, "c", 4, 4);
    expect([...cache.keys()]).toEqual(["a", "c"]);
    expect(cache.get("a")?.value).toBe(3);
  });

  it("ignores an answer older than the one it holds", () => {
    const cache: LiveCache<string> = new Map();
    remember(cache, 2, "a", "new", 5);
    remember(cache, 2, "a", "old", 4);
    expect(cache.get("a")?.value).toBe("new");
  });
});
