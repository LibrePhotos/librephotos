import { beforeEach, expect, it, vi } from "vitest";

const asked = vi.hoisted(() => [] as string[]);
vi.mock("../ipc", () => ({
  editSource: async (path: string) => {
    asked.push(path);
    return new ArrayBuffer(1);
  },
  giveUpEditSources: () => undefined,
}));

const { inPhotoLane } = await import("../edits/photoLane");
const { fetchEditSource, leaveEditSources } = await import("./sources");

function heldLane(path: string): () => Promise<void> {
  let free = (): void => undefined;
  const gate = new Promise<void>(done => (free = done));
  const held = inPhotoLane(path, () => gate);
  return () => {
    free();
    return held;
  };
}

beforeEach(() => void (asked.length = 0));

it("the editor loads a photo after the writes to it are done", async () => {
  const release = heldLane("D:/a.jpg");
  const source = fetchEditSource("D:/a.jpg");
  await fetchEditSource("D:/b.jpg");
  expect(asked).toEqual(["D:/b.jpg"]);
  await release();
  await source;
  expect(asked).toEqual(["D:/b.jpg", "D:/a.jpg"]);
});

it("an editor that closed meanwhile asks for nothing", async () => {
  const release = heldLane("D:/a.jpg");
  const source = fetchEditSource("D:/a.jpg");
  leaveEditSources();
  await release();
  await expect(source).rejects.toThrow();
  expect(asked).toEqual([]);
});
