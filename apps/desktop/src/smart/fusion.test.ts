import { describe, expect, it } from "vitest";
import { cutSemantic, fuse, fuseRows } from "./fusion";

describe("fusing word and meaning matches like the server", () => {
  it("puts a photo high on both lists first", () => {
    const ranked = fuse(["a", "b", "c"], ["c", "d", "a"]);
    expect(ranked.slice(0, 2)).toEqual(["a", "c"]);
    expect(new Set(ranked)).toEqual(new Set(["a", "b", "c", "d"]));
  });

  it("keeps the order equal scores were found in", () => {
    expect(fuse(["a"], ["b"])).toEqual(["a", "b"]);
  });

  it("lets weights tip the balance", () => {
    expect(fuse(["a"], ["b"], 60, { lexical: 1, semantic: 2 })).toEqual(["b", "a"]);
  });

  it("works with one list alone", () => {
    expect(fuse([], ["x", "y"])).toEqual(["x", "y"]);
  });

  it("drops meaning matches below the floor", () => {
    expect(cutSemantic([{ id: "a", score: 0.31 }, { id: "b", score: 0.16 }, { id: "c", score: 0.1 }], 0.15)).toEqual(["a", "b"]);
  });
});

describe("fused rows", () => {
  const row = (id: string, created_at: number | null) => ({ id, created_at });
  const a = row("a", 3);
  const b = row("b", 1);
  const c = row("c", 2);

  it("lists the best match first for relevance and each photo once", () => {
    expect(fuseRows([a, b], [b, c], "relevance").map(r => r.id)).toEqual(["b", "a", "c"]);
  });

  it("orders the same matches by date for newest and oldest", () => {
    expect(fuseRows([a, b], [b, c], "newest").map(r => r.id)).toEqual(["a", "c", "b"]);
    expect(fuseRows([a, b], [b, c], "oldest").map(r => r.id)).toEqual(["b", "c", "a"]);
  });

  it("answers with the word matches alone when meaning found nothing", () => {
    expect(fuseRows([a, b], [], "relevance")).toEqual([a, b]);
  });
});
