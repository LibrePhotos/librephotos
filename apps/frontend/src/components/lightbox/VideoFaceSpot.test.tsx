import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { VideoFaceSpot } from "./VideoFaceSpot";

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

function stubVideo(video: HTMLVideoElement) {
  let time = 0;
  const values: Record<string, number> = {
    videoWidth: 1920,
    videoHeight: 1080,
    clientWidth: 800,
    clientHeight: 800,
    offsetLeft: 0,
    offsetTop: 0,
    readyState: 1,
  };
  Object.entries(values).forEach(([name, value]) =>
    Object.defineProperty(video, name, { configurable: true, get: () => value })
  );
  Object.defineProperty(video, "currentTime", { configurable: true, get: () => time });
  return async (seconds: number) => {
    time = seconds;
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });
  };
}

async function renderSpot(seconds: number) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const video = document.createElement("video");
  const playTo = stubVideo(video);
  const videoRef = { current: video };
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <VideoFaceSpot videoRef={videoRef} face={{ box: { top: 108, bottom: 540, left: 960, right: 1440 }, seconds }} />
    );
  });
  const spot = () => defined(container.firstElementChild);
  const unmount = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return { spot, playTo, unmount };
}

describe("the face's box on a video from the faces review", () => {
  it("sits on the picture inside the letterbox, in the frame's own pixels", async () => {
    const { spot, unmount } = await renderSpot(0);

    expect(spot().getAttribute("style")).toContain("top: 175px");
    expect(spot().getAttribute("style")).toContain("height: 450px");
    const face = defined(spot().firstElementChild);
    expect(face.getAttribute("style")).toContain("left: 50%");
    expect(face.getAttribute("style")).toContain("top: 10%");
    expect(face.hasAttribute("data-spotlight")).toBe(true);
    await unmount();
  });

  it("shows at the face's time, fades out once playback moves on, and comes back there", async () => {
    const { spot, playTo, unmount } = await renderSpot(12);

    expect(spot().hasAttribute("data-shown")).toBe(false);
    await playTo(12);
    expect(spot().hasAttribute("data-shown")).toBe(true);
    await playTo(14);
    expect(spot().hasAttribute("data-shown")).toBe(false);
    await playTo(11.5);
    expect(spot().hasAttribute("data-shown")).toBe(true);
    await unmount();
  });
});
