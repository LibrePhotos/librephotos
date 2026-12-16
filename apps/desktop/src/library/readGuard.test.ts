import { describe, expect, it } from "vitest";
import { createReadGuard } from "./readGuard";

const row = (uri: string) => ({ uri });

type End = "died" | "idle" | "closed" | "killed";

function library(files: readonly string[], deadly: readonly string[] = [], batchSize = 3) {
  let stored: string | null = null;
  const pending = new Set(files);
  const read: string[] = [];
  const failed: string[] = [];
  const closeGracefully = () => {
    if (stored) stored = JSON.stringify({ ...JSON.parse(stored), paths: [] });
  };
  const start = async (stop: { closed?: number; killed?: number } = {}): Promise<End> => {
    const guard = createReadGuard({
      get: async () => stored,
      set: async value => {
        stored = value;
      },
    });
    for (const path of await guard.start()) if (pending.delete(path)) failed.push(path);
    for (let reads = 0; ; reads++) {
      const batch = guard.next([...pending].slice(0, batchSize).map(row));
      if (batch.length === 0) {
        await guard.idle();
        return "idle";
      }
      await guard.reading(batch);
      if (reads === stop.killed) return "killed";
      if (reads === stop.closed) {
        closeGracefully();
        return "closed";
      }
      if (batch.some(r => deadly.includes(r.uri))) return "died";
      for (const r of batch) {
        read.push(r.uri);
        pending.delete(r.uri);
      }
      guard.read(batch);
    }
  };
  return { start, read, failed, stored: () => stored };
}

const manyFiles = Array.from({ length: 600 }, (_, i) => `f${i}`);

describe("the read guard", () => {
  it("gives up on the one file that ended two reads alone and reads the others", async () => {
    const lib = library(["a", "b", "bad", "c", "d"], ["bad"]);
    const ends = [await lib.start(), await lib.start(), await lib.start(), await lib.start()];
    expect(ends).toEqual(["died", "died", "died", "idle"]);
    expect(lib.failed).toEqual(["bad"]);
    expect([...lib.read].sort()).toEqual(["a", "b", "c", "d"]);
    expect(lib.stored()).toBeNull();
    expect(await lib.start()).toBe("idle");
    expect(lib.failed).toEqual(["bad"]);
  });

  it("finds several such files, after two ends each and one for their batch", async () => {
    const lib = library(["bad1", "a", "bad2", "b"], ["bad1", "bad2"]);
    const ends: string[] = [];
    while (ends.at(-1) !== "idle" && ends.length < 10) ends.push(await lib.start());
    expect(ends.length).toBeLessThanOrEqual(6);
    expect([...lib.failed].sort()).toEqual(["bad1", "bad2"]);
    expect([...lib.read].sort()).toEqual(["a", "b"]);
  });

  it("gives up on no file after short sessions that were closed while it read", async () => {
    const lib = library(manyFiles, [], 256);
    for (let i = 0; i < 5; i++) expect(await lib.start({ closed: 0 })).toBe("closed");
    expect(await lib.start()).toBe("idle");
    expect(lib.failed).toEqual([]);
    expect(lib.read).toHaveLength(600);
  });

  it("gives up on no file after sessions that were ended from outside at different files", async () => {
    const lib = library(manyFiles, [], 256);
    for (let i = 0; i < 5; i++) expect(await lib.start({ killed: 0 })).toBe("killed");
    expect(await lib.start()).toBe("idle");
    expect(lib.failed).toEqual([]);
    expect(lib.read).toHaveLength(600);
  });

  it("still finds the deadly file when the app is closed between its ends", async () => {
    const lib = library(["a", "bad"], ["bad"]);
    expect(await lib.start()).toBe("died");
    expect(await lib.start({ closed: 0 })).toBe("closed");
    expect(await lib.start()).toBe("died");
    expect(await lib.start({ closed: 0 })).toBe("closed");
    expect(await lib.start()).toBe("died");
    expect(await lib.start()).toBe("idle");
    expect(lib.failed).toEqual(["bad"]);
  });

  it("counts an end once when the next session ends before it reads", async () => {
    let stored: string | null = JSON.stringify({ paths: ["a"], alone: true, suspects: ["a"], ends: {} });
    const store = {
      get: async () => stored,
      set: async (value: string | null) => {
        stored = value;
      },
    };
    for (let i = 0; i < 3; i++) expect(await createReadGuard(store).start()).toEqual([]);
    expect(JSON.parse(stored)).toEqual({ paths: [], alone: false, suspects: ["a"], ends: { a: 1 } });
    stored = "not json";
    expect(await createReadGuard(store).start()).toEqual([]);
  });
});
