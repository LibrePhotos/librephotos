import type { DuplicateCandidate } from "@librephotos/local-db";
import { describe, expect, it } from "vitest";
import { exactCopyGroups, findDuplicates, formatRank, groupKey, pickKeep, trashPlan, visualDuplicateGroups, type VisualGrouper } from "./duplicates";

function row(id: string, extra: Partial<DuplicateCandidate> = {}): DuplicateCandidate {
  return {
    id,
    uri: `/p/${id}.jpg`,
    name: `${id}.jpg`,
    type: "image",
    size_bytes: 1000,
    modified_at: 0,
    created_at: 0,
    width: 100,
    height: 100,
    md5: null,
    phash: null,
    format: null,
    camera: null,
    taken_at: null,
    ...extra,
  } as DuplicateCandidate;
}

const hamming = (a: string, b: string) => {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x > 0n) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
};

const naiveGrouper: VisualGrouper = async (hashes, threshold) => {
  const parent = hashes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i] ?? i)));
  hashes.forEach((a, i) =>
    hashes.forEach((b, j) => {
      if (j > i && a && b && hamming(a, b) <= threshold) parent[find(j)] = find(i);
    }),
  );
  const groups = new Map<number, number[]>();
  hashes.forEach((h, i) => {
    if (!h) return;
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), i]);
  });
  return [...groups.values()].filter(g => g.length > 1);
};

describe("keep pick", () => {
  it("keeps the largest resolution first", () => {
    expect(pickKeep([row("small", { width: 10, height: 10, size_bytes: 9e9 }), row("big", { width: 4000, height: 3000 })])?.id).toBe("big");
  });
  it("prefers the original format at the same resolution", () => {
    expect(pickKeep([row("web", { uri: "/p/a.webp" }), row("jpg", { uri: "/p/a.jpg" }), row("tif", { uri: "/p/a.tif" })])?.id).toBe("tif");
    expect(formatRank({ type: "raw", uri: "/p/a.cr3" })).toBe(0);
  });
  it("then the bigger file, then the older copy, then the shorter path", () => {
    expect(pickKeep([row("a", { size_bytes: 1 }), row("b", { size_bytes: 2 })])?.id).toBe("b");
    expect(pickKeep([row("new", { modified_at: 5 }), row("old", { modified_at: 1 })])?.id).toBe("old");
    expect(pickKeep([row("x", { uri: "/p/copy/x.jpg" }), row("y", { uri: "/p/x.jpg" })])?.id).toBe("y");
  });
});

describe("grouping", () => {
  it("groups exact copies by MD5", () => {
    const groups = exactCopyGroups([row("a", { md5: "m" }), row("b", { md5: "m", width: 200 }), row("c", { md5: "n" })]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.keepId).toBe("b");
    expect(groups[0]?.key).toBe(groupKey("exact_copy", [{ id: "b" }, { id: "a" }]));
    expect(groups[0]?.savings).toBe(1000);
  });

  it("groups look-alikes within the Hamming threshold, transitively", async () => {
    const rows = [row("a", { phash: "0000000000000000" }), row("b", { phash: "00000000000003ff" }), row("c", { phash: "00000000000fffff" }), row("d", { phash: "ffffffffffffffff" })];
    const groups = await visualDuplicateGroups(rows, naiveGrouper);
    expect(groups.map(g => g.members.map(m => m.id).sort())).toEqual([["a", "b", "c"]]);
  });

  it("shows exact copies once among look-alikes", async () => {
    const rows = [row("a", { md5: "m", phash: "0000000000000000" }), row("b", { md5: "m", phash: "0000000000000000" })];
    expect(await visualDuplicateGroups(rows, naiveGrouper)).toEqual([]);
    const all = await findDuplicates(rows, naiveGrouper);
    expect(all.map(g => g.kind)).toEqual(["exact_copy"]);
  });
});

describe("trashPlan", () => {
  const group = exactCopyGroups([row("a", { md5: "m" }), row("b", { md5: "m" })])[0];
  it("never trashes the kept copy", () => {
    if (!group) throw new Error("no group");
    expect(trashPlan(group, "a").map(r => r.id)).toEqual(["b"]);
    expect(trashPlan(group, "missing")).toEqual([]);
  });
});
