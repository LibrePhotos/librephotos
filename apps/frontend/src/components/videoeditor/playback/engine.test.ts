import type { MovieClip, MovieDocument, MovieMedia, MovieVideoClip } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import type { AudioRouter } from "./audioRouter";
import { createMovieEngine, type EngineOptions } from "./engine";
import { fakeCanvas, fakeFrames, fakeImage, fakeMedia, type FakeMedia } from "./fakeMedia.test-utils";
import type { MediaUrls } from "./sources";

const A = "4f1c2d3e-0000-4000-8000-00000000000a";
const B = "4f1c2d3e-0000-4000-8000-00000000000b";
const P = "4f1c2d3e-0000-4000-8000-00000000000c";

const entry = (hash: string, patch: Partial<MovieMedia> = {}): MovieMedia => ({
  image_hash: hash,
  type: "video",
  duration: 20,
  width: 1920,
  height: 1080,
  has_audio: true,
  playback_type: null,
  thumbnail_version: 1,
  trim_start: null,
  trim_end: null,
  available: true,
  ...patch,
});

const video = (
  id: string,
  photoId: string,
  start: number,
  end: number,
  patch: Partial<MovieVideoClip> = {}
): MovieVideoClip => ({
  id,
  photo_id: photoId,
  kind: "video",
  start,
  end,
  speed: 1,
  volume: 1,
  fit: "fit",
  dissolve: 0,
  ...patch,
});

const doc = (clips: MovieClip[], music: MovieDocument["music"] = null): MovieDocument => ({
  version: 1,
  aspect: "16:9",
  clips,
  titles: [],
  music,
});

const urls: MediaUrls = {
  video: (media, converted) => `/v/${media.image_hash}${converted ? "?transcode=1" : ""}`,
  picture: media => `/p/${media.image_hash}`,
  startsConverted: media => media.playback_type === "bad",
};

function setup(options: Partial<EngineOptions> = {}, controllableVolume = true) {
  const videos: FakeMedia<HTMLVideoElement>[] = [];
  const audios: FakeMedia<HTMLAudioElement>[] = [];
  const frames = fakeFrames(seconds => [...videos, ...audios].forEach(media => media.advance(seconds)));
  const timers: Array<() => void> = [];
  const canvas = fakeCanvas();
  const engine = createMovieEngine({
    createCanvas: () => canvas.element,
    urls,
    now: frames.now,
    requestFrame: frames.requestFrame,
    cancelFrame: frames.cancelFrame,
    createVideo: () => {
      const media = fakeMedia(document.createElement("video"), controllableVolume);
      videos.push(media);
      return media.element;
    },
    createImage: fakeImage,
    createAudio: () => {
      const media = fakeMedia(document.createElement("audio"), controllableVolume);
      audios.push(media);
      return media.element;
    },
    createAudioRouter: () => null,
    setTimer: callback => timers.push(callback),
    clearTimer: () => undefined,
    ...options,
  });
  const stage = document.createElement("div");
  Object.defineProperties(stage, { clientWidth: { value: 640 }, clientHeight: { value: 360 } });
  engine.attach(stage);
  const visible = () => videos.filter(media => media.element.style.visibility === "visible");
  const bySrc = (src: string) => videos.find(media => media.element.getAttribute("src") === src);
  return { engine, videos, audios, frames, timers, stage, visible, bySrc, canvas };
}

const media = { [A]: entry("ha"), [B]: entry("hb"), [P]: entry("hp", { type: "image", duration: null }) };

describe("movie engine", () => {
  it("shows the first frame of the first clip and preloads the next at its start", () => {
    const { engine, bySrc, visible } = setup();
    engine.load({ document: doc([video("a", A, 2, 4), video("b", B, 5, 8)]), media, musicUrl: null });
    expect(visible().map(media => media.element.getAttribute("src"))).toEqual(["/v/ha"]);
    expect(bySrc("/v/ha")?.element.currentTime).toBe(2);
    expect(bySrc("/v/hb")?.element.currentTime).toBe(5);
    expect(bySrc("/v/hb")?.element.paused).toBe(true);
  });

  it("plays across a cut on one clock", () => {
    const { engine, bySrc, frames, visible } = setup();
    engine.load({ document: doc([video("a", A, 2, 4), video("b", B, 5, 8)]), media, musicUrl: null });
    engine.play();
    expect(engine.state.get().playing).toBe(true);
    frames.run(1);
    expect(engine.time.get()).toBeCloseTo(1, 1);
    expect(bySrc("/v/ha")?.element.currentTime).toBeCloseTo(3, 1);
    frames.run(1.5);
    expect(engine.time.get()).toBeCloseTo(2.5, 1);
    expect(visible().map(media => media.element.getAttribute("src"))).toEqual(["/v/hb"]);
    expect(bySrc("/v/hb")?.element.paused).toBe(false);
    expect(bySrc("/v/hb")?.element.currentTime).toBeCloseTo(5.5, 1);
    frames.run(3);
    expect(engine.state.get()).toMatchObject({ playing: false, ended: true });
    expect(engine.time.get()).toBe(5);
  });

  it("mixes a dissolve by opacity and by volume", () => {
    const { engine, bySrc } = setup();
    engine.load({
      document: doc([video("a", A, 0, 4, { dissolve: 1, volume: 0.8 }), video("b", B, 0, 4)]),
      media,
      musicUrl: null,
    });
    engine.seek(3.5);
    const over = bySrc("/v/hb")?.element;
    const under = bySrc("/v/ha")?.element;
    expect(over?.style.opacity).toBe("0.5");
    expect(Number(over?.style.zIndex)).toBeGreaterThan(Number(under?.style.zIndex));
    expect(over?.volume).toBeCloseTo(0.5);
    expect(under?.volume).toBeCloseTo(0.4);
    expect(over?.currentTime).toBeCloseTo(0.5);
  });

  it("holds the last picture while the frame of a seek decodes, and drops it once the frame is there", () => {
    const { engine, bySrc, canvas, visible } = setup();
    engine.load({ document: doc([video("a", A, 0, 4), video("b", B, 0, 4)]), media, musicUrl: null });
    const shown = bySrc("/v/ha");
    const next = bySrc("/v/hb");
    next?.setReady(1);
    next?.setSeeking(true);
    engine.seek(5);
    expect(visible()).toEqual([]);
    expect(canvas.element.style.visibility).toBe("visible");
    expect(canvas.drawn()).toContain(shown?.element);
    next?.setReady(4);
    next?.setSeeking(false);
    next?.fire("seeked");
    expect(visible().map(media => media.element.getAttribute("src"))).toEqual(["/v/hb"]);
    expect(canvas.element.style.visibility).toBe("hidden");
  });

  it("keeps the held picture through a run of seeks that never decode", () => {
    const { engine, bySrc, canvas } = setup();
    engine.load({ document: doc([video("a", A, 0, 8)]), media, musicUrl: null });
    const only = bySrc("/v/ha");
    engine.seek(1);
    only?.setReady(1);
    only?.setSeeking(true);
    for (const time of [2, 3, 4, 5]) engine.seek(time);
    expect(canvas.element.style.visibility).toBe("visible");
    expect(canvas.drawn()).toHaveLength(1);
  });

  it("shows no held picture from before playback while playback buffers", () => {
    const { engine, bySrc, canvas, frames } = setup();
    engine.load({ document: doc([video("a", A, 0, 8)]), media, musicUrl: null });
    engine.seek(1);
    engine.play();
    bySrc("/v/ha")?.setReady(1);
    frames.run(0.2);
    expect(engine.state.get().buffering).toBe(true);
    expect(canvas.element.style.visibility).toBe("hidden");
  });

  it("shows one clip alone without its dissolve when asked to", () => {
    const { engine, bySrc } = setup();
    engine.load({ document: doc([video("a", A, 0, 4, { dissolve: 1 }), video("b", B, 0, 4)]), media, musicUrl: null });
    engine.seek(3.9, "a");
    expect(bySrc("/v/ha")?.element.style.visibility).toBe("visible");
    expect(bySrc("/v/ha")?.element.style.opacity).toBe("1");
    expect(bySrc("/v/hb")?.element.style.visibility).toBe("hidden");
    engine.seek(3, "b");
    expect(bySrc("/v/hb")?.element.style.opacity).toBe("1");
    expect(bySrc("/v/ha")?.element.style.visibility).toBe("hidden");
  });

  it("plays a clip at its speed", () => {
    const { engine, bySrc, frames } = setup();
    engine.load({ document: doc([video("a", A, 0, 8, { speed: 2 })]), media, musicUrl: null });
    engine.play();
    frames.run(1);
    expect(bySrc("/v/ha")?.element.playbackRate).toBe(2);
    expect(bySrc("/v/ha")?.element.currentTime).toBeCloseTo(2, 1);
    expect(engine.time.get()).toBeCloseTo(1, 1);
  });

  it("holds the clock while the clip on screen buffers", () => {
    const { engine, bySrc, frames } = setup();
    engine.load({ document: doc([video("a", A, 0, 8)]), media, musicUrl: null });
    engine.play();
    frames.run(0.5);
    const playing = bySrc("/v/ha");
    playing?.setReady(2);
    frames.run(1);
    expect(engine.state.get().buffering).toBe(true);
    const held = engine.time.get();
    frames.run(1);
    expect(engine.time.get()).toBeCloseTo(held, 2);
    playing?.setReady(4);
    frames.run(0.5);
    expect(engine.state.get().buffering).toBe(false);
    expect(engine.time.get()).toBeGreaterThan(held + 0.3);
  });

  it("follows the video on screen when it runs behind the wall clock", () => {
    const { engine, bySrc, frames } = setup();
    engine.load({ document: doc([video("a", A, 0, 8)]), media, musicUrl: null });
    engine.play();
    frames.run(1);
    const element = bySrc("/v/ha")?.element;
    if (element) element.currentTime = 0.7;
    frames.run(0.1);
    expect(engine.time.get()).toBeCloseTo(0.8, 1);
  });

  it("seeks to the frame and steps by frames when paused", () => {
    const { engine, bySrc } = setup();
    engine.load({ document: doc([video("a", A, 1, 5)]), media, musicUrl: null });
    engine.seek(2);
    expect(bySrc("/v/ha")?.element.currentTime).toBe(3);
    engine.step(3);
    expect(engine.time.get()).toBeCloseTo(2.1, 5);
    engine.step(-90);
    expect(engine.time.get()).toBe(0);
  });

  it("asks for a conversion when the browser cannot play the file, and fails after it", () => {
    const { engine, videos } = setup();
    engine.load({ document: doc([video("a", A, 0, 4)]), media, musicUrl: null });
    const first = videos.find(media => media.element.getAttribute("src") === "/v/ha");
    first?.fire("error");
    expect(first?.element.getAttribute("src")).toBe("/v/ha?transcode=1");
    expect(engine.state.get().sources[A]).toBe("loading");
    first?.fire("error");
    expect(engine.state.get().sources[A]).toBe("failed");
  });

  it("converts up front by the playback type and waits until the conversion can seek", () => {
    const { engine, videos, timers } = setup();
    engine.load({
      document: doc([video("a", A, 3, 6)]),
      media: { [A]: entry("ha", { playback_type: "bad" }) },
      musicUrl: null,
    });
    const slot = videos.find(media => media.element.getAttribute("src") === "/v/ha?transcode=1");
    slot?.setSeekable(false);
    slot?.fire("loadedmetadata");
    expect(engine.state.get().sources[A]).toBe("converting");
    expect(slot?.element.style.visibility).toBe("hidden");
    slot?.setSeekable(true);
    timers.shift()?.();
    slot?.fire("loadedmetadata");
    expect(engine.state.get().sources[A]).toBe("ready");
  });

  it("plays over a missing clip in black and reports it", () => {
    const { engine, frames } = setup();
    engine.load({
      document: doc([video("a", A, 0, 2), video("b", B, 0, 2)]),
      media: { [A]: entry("ha", { available: false }), [B]: entry("hb") },
      musicUrl: null,
    });
    expect(engine.state.get().sources[A]).toBe("missing");
    engine.play();
    frames.run(1);
    expect(engine.time.get()).toBeCloseTo(1, 1);
  });

  it("shows a photo for its duration", () => {
    const { engine, stage } = setup();
    engine.load({
      document: doc([{ id: "p", photo_id: P, kind: "photo", duration: 2, fit: "fill", dissolve: 0 }]),
      media,
      musicUrl: null,
    });
    const image = stage.querySelector("img[src='/p/hp']");
    expect(image).not.toBeNull();
    expect(image instanceof HTMLElement && image.style.objectFit).toBe("cover");
    expect(image instanceof HTMLElement && image.style.visibility).toBe("visible");
  });

  it("raises a clip above full volume through a gain, or caps it without one", () => {
    const gains: number[] = [];
    const router: AudioRouter = {
      route: () => ({ setGain: gain => gains.push(gain) }),
      resume: async () => undefined,
      close: () => undefined,
    };
    const louder = setup({ createAudioRouter: () => router });
    louder.engine.load({ document: doc([video("a", A, 0, 4, { volume: 2 })]), media, musicUrl: null });
    louder.engine.play();
    expect(gains.at(-1)).toBe(2);
    expect(louder.engine.state.get().audio).toBe("webaudio");
    const capped = setup();
    capped.engine.load({ document: doc([video("a", A, 0, 4, { volume: 2 })]), media, musicUrl: null });
    capped.engine.play();
    expect(capped.bySrc("/v/ha")?.element.volume).toBe(1);
    expect(capped.engine.state.get().audio).toBe("limited");
  });

  it("mutes every element and keeps the music in step with a fade at the end", () => {
    const { engine, audios, frames } = setup();
    engine.load({
      document: doc([video("a", A, 0, 4)], { volume: 0.5, start: 10, fade_out: true }),
      media,
      musicUrl: "/music",
    });
    const music = audios[0];
    engine.play();
    frames.run(1);
    expect(music?.element.paused).toBe(false);
    expect(music?.element.currentTime).toBeCloseTo(11, 1);
    if (music) music.element.currentTime = 20;
    frames.run(0.1);
    expect(music?.element.currentTime).toBeCloseTo(11.1, 1);
    frames.run(2);
    expect(music?.element.volume).toBeCloseTo(0.5 * 0.45, 1);
    engine.setMuted(true);
    expect(music?.element.muted).toBe(true);
  });

  it("does not play an empty movie and stops everything on dispose", () => {
    const { engine, stage, videos } = setup();
    engine.play();
    expect(engine.state.get().playing).toBe(false);
    engine.load({ document: doc([video("a", A, 0, 4)]), media, musicUrl: null });
    engine.play();
    engine.dispose();
    expect(stage.children).toHaveLength(0);
    expect(videos.every(media => media.element.paused)).toBe(true);
  });
});
