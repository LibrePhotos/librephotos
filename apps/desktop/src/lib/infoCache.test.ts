import { describe, expect, it, vi } from "vitest";
import type { FileEntry } from "../ipc";

const fake = vi.hoisted(() => ({ unread: "file" as "file" | null, asked: 0 }));
vi.mock("../ipc", () => ({
  imageInfo: (path: string) => {
    fake.asked++;
    return Promise.resolve({ path, unread: fake.unread });
  },
}));

const { getInfo, peekInfo } = await import("./infoCache");

const clip: FileEntry = { path: "/p/c.mp4", name: "c.mp4", size: 10, modifiedMs: 1, sidecarMs: null, kind: "video" };

describe("the info cache", () => {
  it("asks again for a file that could not be read, and once for one that could", async () => {
    await getInfo(clip);
    expect(peekInfo(clip)).toBeNull();
    fake.unread = null;
    await getInfo(clip);
    expect(peekInfo(clip)).toMatchObject({ path: clip.path, unread: null });
    await getInfo(clip);
    expect(fake.asked).toBe(2);
  });
});
