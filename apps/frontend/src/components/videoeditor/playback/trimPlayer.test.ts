import { describe, expect, it } from "vitest";
import { fakeFrames, fakeMedia, type FakeMedia } from "./fakeMedia.test-utils";
import { createTrimPlayer } from "./trimPlayer";

function setup() {
  let media: FakeMedia<HTMLVideoElement> | null = null;
  const frames = fakeFrames(seconds => media?.advance(seconds));
  const player = createTrimPlayer({
    createVideo: () => {
      media = fakeMedia(document.createElement("video"));
      return media.element;
    },
    requestFrame: frames.requestFrame,
    cancelFrame: frames.cancelFrame,
  });
  if (media === null) throw new Error("no video");
  const video: FakeMedia<HTMLVideoElement> = media;
  video.setDuration(10);
  player.load({ url: "/v", convertedUrl: "/v?transcode=1", startConverted: false });
  return { player, video, frames };
}

describe("trim player", () => {
  it("plays from the in point and stops at the out point without looping", () => {
    const { player, video, frames } = setup();
    player.setRange(2, 3);
    expect(video.element.currentTime).toBe(2);
    player.play();
    frames.run(0.5);
    expect(player.time.get()).toBeCloseTo(2.5, 1);
    frames.run(1);
    expect(player.state.get().playing).toBe(false);
    expect(player.time.get()).toBe(3);
    player.play();
    expect(video.element.currentTime).toBe(2);
  });

  it("seeks within the video and steps by frames", () => {
    const { player } = setup();
    player.seek(99);
    expect(player.time.get()).toBe(10);
    player.seek(1);
    player.step(-3);
    expect(player.time.get()).toBeCloseTo(0.9, 5);
  });

  it("falls back to the conversion and then reports a failure", () => {
    const { player, video } = setup();
    video.fire("error");
    expect(video.element.getAttribute("src")).toBe("/v?transcode=1");
    video.setSeekable(false);
    video.fire("loadedmetadata");
    expect(player.state.get().status).toBe("converting");
    video.fire("error");
    expect(player.state.get().status).toBe("failed");
  });
});
