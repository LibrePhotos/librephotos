import { expect, it, vi } from "vitest";
import type { FileEntry } from "../ipc";
import { playbackWith } from "./useVideoPlayback";

vi.mock("../ipc", () => ({
  convertedVideoUrl: (file: FileEntry, from: number, turn: string) => `${file.path} ${from} ${turn}`,
  tellVideoPlayed: vi.fn(),
}));

const FILE: FileEntry = { path: "/v/a.mp4", name: "a.mp4", size: 1, modifiedMs: 1, kind: "video" };

it("plays through ffmpeg, asks for it, or gives up", () => {
  const ready = playbackWith(FILE, { state: "ready", seconds: 7 }, "error");
  expect(ready.state === "converted" && ready.conversion.seconds).toBe(7);
  expect(ready.state === "converted" && ready.conversion.url(1.5, "t")).toBe("/v/a.mp4 1.5 t");
  const missing = { state: "missing" as const, install: "sudo apt install ffmpeg" };
  expect(playbackWith(FILE, missing, "noPicture")).toEqual({ state: "needs", player: missing });
  expect(playbackWith(FILE, { state: "broken" }, "error")).toEqual({ state: "failed" });
});

it("keeps playing a file that has sound only", () => {
  expect(playbackWith(FILE, { state: "broken" }, "noPicture")).toEqual({ state: "native" });
});
