import { sendInChunks } from "./sendInChunks";

describe("sendInChunks", () => {
  it("sends one chunk after the other and adds up what changed", async () => {
    const parts: string[][] = [];
    const outcome = await sendInChunks(
      ["a", "b", "c", "d", "e"],
      async (part) => {
        parts.push([...part]);
        return part.length;
      },
      2
    );
    expect(parts).toEqual([["a", "b"], ["c", "d"], ["e"]]);
    expect(outcome).toEqual({ sent: 5, changed: 5, failed: 0 });
  });

  it("stops at the first chunk that fails and counts the rest as not sent", async () => {
    let calls = 0;
    const outcome = await sendInChunks(
      ["a", "b", "c", "d", "e"],
      async (part) => {
        calls += 1;
        if (calls === 2) throw new Error("offline");
        return part.length;
      },
      2
    );
    expect(calls).toBe(2);
    expect(outcome).toEqual({ sent: 2, changed: 2, failed: 3 });
  });
});
