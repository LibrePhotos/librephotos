import { describe, expect, it } from "vitest";
import { createReadGuard } from "./readGuard";

const row = (uri: string) => ({ uri });

function library(files: readonly string[], deadly: readonly string[]) {
  let stored: string | null = null;
  const pending = new Set(files);
  const read: string[] = [];
  const failed: string[] = [];
  const start = async (): Promise<"died" | "idle"> => {
    const guard = createReadGuard({
      get: async () => stored,
      set: async value => {
        stored = value;
      },
    });
    const culprit = await guard.start();
    if (culprit !== null) {
      failed.push(culprit);
      pending.delete(culprit);
    }
    for (;;) {
      const batch = guard.next([...pending].slice(0, 3).map(row));
      if (batch.length === 0) {
        await guard.idle();
        return "idle";
      }
      await guard.reading(batch);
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

describe("the read guard", () => {
  it("gives up on the one file that ended two starts and reads the others", async () => {
    const lib = library(["a", "b", "bad", "c", "d"], ["bad"]);
    expect([await lib.start(), await lib.start(), await lib.start()]).toEqual(["died", "died", "idle"]);
    expect(lib.failed).toEqual(["bad"]);
    expect([...lib.read].sort()).toEqual(["a", "b", "c", "d"]);
    expect(lib.stored()).toBeNull();
    expect(await lib.start()).toBe("idle");
    expect(lib.failed).toEqual(["bad"]);
  });

  it("finds several such files, one for each two starts at most", async () => {
    const lib = library(["bad1", "a", "bad2", "b"], ["bad1", "bad2"]);
    const ends: string[] = [];
    while (ends.at(-1) !== "idle" && ends.length < 10) ends.push(await lib.start());
    expect(ends.length).toBeLessThanOrEqual(5);
    expect([...lib.failed].sort()).toEqual(["bad1", "bad2"]);
    expect([...lib.read].sort()).toEqual(["a", "b"]);
  });

  it("gives up on nothing when the app was closed once while it read", async () => {
    let stored: string | null = null;
    const store = {
      get: async () => stored,
      set: async (value: string | null) => {
        stored = value;
      },
    };
    const first = createReadGuard(store);
    await first.start();
    await first.reading([row("a")]);
    const second = createReadGuard(store);
    expect(await second.start()).toBeNull();
    expect(second.next([row("a"), row("b")])).toEqual([row("a")]);
    stored = "not json";
    expect(await createReadGuard(store).start()).toBeNull();
  });
});
