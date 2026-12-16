import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FileEntry, VideoPlayer } from "../ipc";

const fake = vi.hoisted(() => ({ videoPlayer: vi.fn() }));

vi.mock("../ipc", () => ({
  convertedVideoUrl: (file: FileEntry, from: number, turn: string) => `${file.path} ${from} ${turn}`,
  serverVideoConverting: vi.fn(),
  tellVideoPlayed: vi.fn(),
  videoPlayer: fake.videoPlayer,
}));

const { playbackWith, useVideoPlayback } = await import("./useVideoPlayback");

const FILE: FileEntry = { path: "/v/a.mp4", name: "a.mp4", size: 1, modifiedMs: 1, kind: "video" };
const READY: VideoPlayer = { state: "ready", seconds: 7 };
const MISSING: VideoPlayer = { state: "missing", install: "sudo apt install ffmpeg" };

let root: Root;
let shown: ReturnType<typeof useVideoPlayback>;

function Probe() {
  shown = useVideoPlayback(FILE);
  return null;
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fake.videoPlayer.mockReset();
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Probe />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("plays through ffmpeg, asks for it, or gives up", () => {
  const ready = playbackWith(FILE, READY, "error");
  expect(ready.state === "converted" && ready.conversion.seconds).toBe(7);
  expect(ready.state === "converted" && ready.conversion.url(1.5, "t")).toBe("/v/a.mp4 1.5 t");
  expect(playbackWith(FILE, MISSING, "noPicture")).toEqual({ state: "needs", player: MISSING });
  expect(playbackWith(FILE, { state: "broken" }, "error")).toEqual({ state: "failed" });
});

it("keeps playing a file that has sound only", () => {
  expect(playbackWith(FILE, { state: "broken" }, "noPicture")).toEqual({ state: "native" });
});

it("plays as soon as ffmpeg is installed and the window is used again", async () => {
  fake.videoPlayer.mockResolvedValueOnce(MISSING).mockResolvedValueOnce(READY);
  await act(async () => shown.onError());
  expect(shown.playback.state).toBe("needs");
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(shown.playback.state).toBe("converted");
});

it("starts a failed conversion once more, then gives up", async () => {
  fake.videoPlayer.mockResolvedValue(READY);
  await act(async () => shown.onError());
  const first = shown.playback;
  await act(async () => shown.onConversionFailed());
  expect(shown.playback.state).toBe("converted");
  expect(shown.playback).not.toBe(first);
  await act(async () => shown.onConversionFailed());
  expect(shown.playback.state).toBe("failed");
});
