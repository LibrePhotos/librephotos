import { afterEach, describe, expect, it, vi } from "vitest";
import { filmstripTimes, frameBatches } from "./frameOrder";
import { createLimiter, isAbort } from "./limit";
import { createSizedCache } from "./lru";
import type { DemuxReader } from "./mediabunnyReader";
import { createMediaReader } from "./mediaReader";
import { peaksOf } from "./peaks";

const bitmap = (width = 16, height = 9): ImageBitmap => ({ width, height, close: () => undefined });

function fakeDemuxer(overrides: Partial<DemuxReader> = {}): DemuxReader {
  return {
    keyframeAtOrBefore: async (_url, time) => Math.floor(time / 2) * 2,
    canDecodeVideo: async () => true,
    hasAudio: async () => true,
    frames: async (_url, times, _height, onFrame) => {
      for (const time of times) onFrame(time, bitmap());
    },
    audioPeaks: async (_url, _from, _to, buckets) => new Float32Array(buckets).fill(0.5),
    dispose: () => undefined,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sized cache", () => {
  it("evicts the least recently used entries past the byte bound", () => {
    const cache = createSizedCache<string>(10);
    cache.set("a", "A", 4);
    cache.set("b", "B", 4);
    cache.get("a");
    cache.set("c", "C", 4);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe("A");
    expect(cache.bytes()).toBe(8);
    cache.set("huge", "H", 11);
    expect(cache.get("huge")).toBeUndefined();
    cache.set("a", "A2", 2);
    expect(cache.bytes()).toBe(6);
  });
});

describe("limiter", () => {
  it("runs at most n tasks at once and drops an aborted waiter", async () => {
    const limit = createLimiter(1);
    let release = () => undefined as void;
    const first = limit(() => new Promise<string>(resolve => (release = () => resolve("one"))));
    const controller = new AbortController();
    const second = limit(async () => "two", controller.signal);
    const third = limit(async () => "three");
    controller.abort();
    await expect(second).rejects.toSatisfy(isAbort);
    release();
    await expect(first).resolves.toBe("one");
    await expect(third).resolves.toBe("three");
  });
});

describe("frame order", () => {
  it("spreads times over a range at the middle of each slot", () => {
    expect(filmstripTimes(0, 4, 4)).toEqual([0.5, 1.5, 2.5, 3.5]);
    expect(filmstripTimes(3, 3, 4)).toEqual([]);
  });

  it("puts the visible frames first, each batch in order", () => {
    expect(frameBatches([0, 1, 2, 3, 4, 5, 6], { from: 3, to: 4 }, 3)).toEqual([[2, 3, 4], [1, 5, 6], [0]]);
    expect(frameBatches([2, 1, 1], undefined, 5)).toEqual([[1, 2]]);
  });
});

describe("peaks", () => {
  it("takes the loudest sample of any channel per bucket", () => {
    const left = new Float32Array([0.1, -0.9, 0.2, 0.3]);
    const right = new Float32Array([0.5, 0, 0, -0.4]);
    expect([...peaksOf([left, right], 2)].map(v => Number(v.toFixed(2)))).toEqual([0.9, 0.4]);
    expect(peaksOf([], 3)).toEqual(new Float32Array(3));
  });
});

const VIDEO = { url: "/media/photos/abc?untrimmed=1", posterUrl: "/media/thumbnails_big/abc", playable: true };

describe("media reader", () => {
  it("decodes frames with the decoder and serves them from the cache next time", async () => {
    const frames = vi.fn(fakeDemuxer().frames);
    const reader = createMediaReader({ batchSize: 1, loadDemuxer: async () => fakeDemuxer({ frames }) });
    const got: number[] = [];
    const request = { video: VIDEO, times: [0.5, 1.5, 2.5], height: 40, visible: { from: 2, to: 3 } };
    expect(await reader.filmstrip(request, time => got.push(time), new AbortController().signal)).toBe("decoder");
    expect(got).toEqual([2.5, 1.5, 0.5]);
    expect(await reader.filmstrip(request, () => undefined, new AbortController().signal)).toBe("none");
    expect(frames).toHaveBeenCalledTimes(3);
  });

  it("falls back to the poster when nothing decodes and the browser cannot play the file", async () => {
    vi.stubGlobal("fetch", async () => new Response(new Blob(["x"]), { status: 200 }));
    vi.stubGlobal("createImageBitmap", async () => bitmap(80, 45));
    const reader = createMediaReader({ loadDemuxer: async () => fakeDemuxer({ canDecodeVideo: async () => false }) });
    const got: number[] = [];
    const method = await reader.filmstrip(
      { video: { ...VIDEO, playable: false }, times: [1, 2], height: 45 },
      time => got.push(time),
      new AbortController().signal
    );
    expect(method).toBe("poster");
    expect(got).toEqual([1, 2]);
  });

  it("tells whether a file has sound, and null when it cannot read the file", async () => {
    const silent = createMediaReader({ loadDemuxer: async () => fakeDemuxer({ hasAudio: async () => false }) });
    expect(await silent.hasAudio("silent.mp4")).toBe(false);
    const sound = createMediaReader({ loadDemuxer: async () => fakeDemuxer() });
    expect(await sound.hasAudio("sound.mp4")).toBe(true);
    const unreadable = createMediaReader({
      loadDemuxer: async () => fakeDemuxer({ hasAudio: () => Promise.reject(new Error("unsupported")) }),
    });
    expect(await unreadable.hasAudio("clip.avi")).toBeNull();
  });

  it("stops on abort", async () => {
    const controller = new AbortController();
    const reader = createMediaReader({
      loadDemuxer: async () =>
        fakeDemuxer({
          frames: async () => {
            controller.abort();
            throw new DOMException("aborted", "AbortError");
          },
        }),
    });
    await expect(
      reader.filmstrip({ video: VIDEO, times: [1], height: 40 }, () => undefined, controller.signal)
    ).rejects.toSatisfy(isAbort);
  });

  it("returns clip peaks, keyframes, and music peaks through decodeAudioData", async () => {
    vi.stubGlobal("fetch", async () => new Response(new ArrayBuffer(8), { status: 200 }));
    const channel = new Float32Array([0.25, -0.75]);
    const reader = createMediaReader({
      loadDemuxer: async () => fakeDemuxer(),
      decodeAudio: async () => ({ numberOfChannels: 1, getChannelData: () => channel }),
    });
    const signal = new AbortController().signal;
    expect(await reader.keyframeAtOrBefore(VIDEO.url, 5.3)).toBe(4);
    expect(await reader.clipPeaks(VIDEO.url, { from: 0, to: 1 }, 4, signal)).toEqual(new Float32Array(4).fill(0.5));
    const withoutCodecs = createMediaReader({
      loadDemuxer: async () => fakeDemuxer({ audioPeaks: async () => null }),
      decodeAudio: async () => ({ numberOfChannels: 1, getChannelData: () => channel }),
    });
    expect([...((await withoutCodecs.musicPeaks("/api/movies/m/music/", 60, 2, signal)) ?? [])]).toEqual([0.25, 0.75]);
  });

  it("streams the music's peaks when it can, and decodes a whole file only when it is short", async () => {
    const fetched = vi.fn(async () => new Response(new ArrayBuffer(8), { status: 200 }));
    vi.stubGlobal("fetch", fetched);
    const decodeAudio = vi.fn(async () => ({ numberOfChannels: 1, getChannelData: () => new Float32Array([0.5]) }));
    const signal = new AbortController().signal;
    const streaming = createMediaReader({ loadDemuxer: async () => fakeDemuxer(), decodeAudio });
    expect(await streaming.musicPeaks("/m1", 3600, 4, signal)).toEqual(new Float32Array(4).fill(0.5));
    expect(decodeAudio).not.toHaveBeenCalled();
    const noCodecs = createMediaReader({
      loadDemuxer: async () => fakeDemuxer({ audioPeaks: async () => null }),
      decodeAudio,
    });
    expect(await noCodecs.musicPeaks("/m2", 3600, 4, signal)).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
    expect(await noCodecs.musicPeaks("/m3", 120, 1, signal)).toEqual(new Float32Array([0.5]));
  });

  it("closes frames it evicts or forgets, but not one still cached under another time", () => {
    const closed: string[] = [];
    const frame = (name: string) => ({ name, close: () => closed.push(name) });
    const cache = createSizedCache<ReturnType<typeof frame>>(8, value => value.close());
    const poster = frame("poster");
    cache.set("a", poster, 4);
    cache.set("b", poster, 4);
    cache.set("c", frame("c"), 4);
    expect(closed).toEqual([]);
    cache.set("d", frame("d"), 4);
    expect(closed).toEqual(["poster"]);
    cache.clear();
    expect(closed).toEqual(["poster", "c", "d"]);
  });
});
