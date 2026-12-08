import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GridClip } from "./TileClips";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

describe("GridClip", () => {
  const realPlay = HTMLMediaElement.prototype.play;
  let plays = 0;

  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    plays = 0;
    HTMLMediaElement.prototype.play = () => {
      plays += 1;
      return Promise.reject(new DOMException("The play() request was interrupted by a call to pause().", "AbortError"));
    };
  });

  afterEach(() => {
    HTMLMediaElement.prototype.play = realPlay;
    vi.restoreAllMocks();
  });

  it("leaves a hover preview that the pointer cut short unreported", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      await act(async () => root.render(<GridClip src="/media/clip.mp4" onFailed={() => undefined} />));
      const video = container.querySelector("video");
      expect(video).not.toBeNull();
      act(() => {
        video?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        video?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
      });
      await nextTask();
      await nextTask();
    } finally {
      process.off("unhandledRejection", onUnhandled);
      act(() => root.unmount());
    }
    expect(plays).toBe(1);
    expect(unhandled).toEqual([]);
  });
});
