import { fetchMedia } from "../../../api_client/media/mediaUrl";
import { frameBatches, type TimeRange } from "./frameOrder";
import { createLimiter, isAbort, type Limiter } from "./limit";
import { createSizedCache } from "./lru";
import type { DemuxReader } from "./mediabunnyReader";
import { channelsOf, peaksOf, type DecodedAudio } from "./peaks";
import { posterFrame, seekingVideoFrames } from "./seekingFrames";

export type VideoFile = Readonly<{
  url: string;
  posterUrl: string;
  playable: boolean;
}>;

type FilmstripRequest = Readonly<{
  video: VideoFile;
  times: readonly number[];
  height: number;
  visible?: TimeRange;
}>;

type FilmstripMethod = "decoder" | "seeking" | "poster" | "none";

export type MediaReader = Readonly<{
  keyframeAtOrBefore: (url: string, time: number, signal?: AbortSignal) => Promise<number | null>;
  hasAudio: (url: string, signal?: AbortSignal) => Promise<boolean | null>;
  filmstrip: (
    request: FilmstripRequest,
    onFrame: (time: number, frame: ImageBitmap) => void,
    signal: AbortSignal
  ) => Promise<FilmstripMethod>;
  clipPeaks: (url: string, range: TimeRange, buckets: number, signal: AbortSignal) => Promise<Float32Array | null>;
  musicPeaks: (url: string, duration: number, buckets: number, signal: AbortSignal) => Promise<Float32Array | null>;
  dispose: () => void;
}>;

export type MediaReaderOptions = Readonly<{
  maxCacheBytes?: number;
  concurrency?: number;
  batchSize?: number;
  loadDemuxer?: () => Promise<DemuxReader>;
  decodeAudio?: (data: ArrayBuffer) => Promise<DecodedAudio>;
}>;

const DEFAULT_CACHE_BYTES = 96 * 1024 * 1024;
const PEAK_BUCKETS_BYTES = 4;
const DECODE_WHOLE_MUSIC_SECONDS = 600;

async function loadMediabunny(): Promise<DemuxReader> {
  const module = await import("./mediabunnyReader");
  return module.createDemuxReader();
}

function decodeWithContext(data: ArrayBuffer): Promise<DecodedAudio> {
  const context = new OfflineAudioContext(1, 1, 44100);
  return context.decodeAudioData(data);
}

const frameKey = (url: string, height: number, time: number) => `f|${url}|${height}|${time.toFixed(3)}`;
const bitmapBytes = (frame: ImageBitmap) => frame.width * frame.height * 4;

export function createMediaReader(options: MediaReaderOptions = {}): MediaReader {
  const frames = createSizedCache<ImageBitmap>(options.maxCacheBytes ?? DEFAULT_CACHE_BYTES, frame => frame.close());
  const peaks = createSizedCache<Float32Array>(8 * 1024 * 1024);
  const limit: Limiter = createLimiter(options.concurrency ?? 2);
  const batchSize = options.batchSize ?? 6;
  const decodeAudio = options.decodeAudio ?? decodeWithContext;
  let demuxer: Promise<DemuxReader> | null = null;
  const demux = () => (demuxer ??= (options.loadDemuxer ?? loadMediabunny)());
  const decodable = new Map<string, Promise<boolean>>();
  const canDecode = (url: string) => {
    let known = decodable.get(url);
    if (known === undefined) {
      known = demux().then(
        reader => reader.canDecodeVideo(url),
        () => false
      );
      decodable.set(url, known);
    }
    return known;
  };

  const deliver =
    (url: string, height: number, onFrame: (time: number, frame: ImageBitmap) => void) =>
    (time: number, frame: ImageBitmap) => {
      frames.set(frameKey(url, height, time), frame, bitmapBytes(frame));
      onFrame(time, frame);
    };

  const filmstrip: MediaReader["filmstrip"] = async (request, onFrame, signal) => {
    const { video, height } = request;
    const missing: number[] = [];
    for (const time of request.times) {
      const cached = frames.get(frameKey(video.url, height, time));
      if (cached === undefined) missing.push(time);
      else onFrame(time, cached);
    }
    if (missing.length === 0) return "none";
    const store = deliver(video.url, height, onFrame);
    const batches = frameBatches(missing, request.visible, batchSize);
    if (await canDecode(video.url)) {
      const reader = await demux();
      try {
        for (const batch of batches) {
          await limit(() => reader.frames(video.url, batch, height, store, signal), signal);
        }
        return "decoder";
      } catch (error) {
        if (isAbort(error)) throw error;
      }
    }
    if (video.playable) {
      try {
        await limit(() => seekingVideoFrames(video.url, batches.flat(), height, store, signal), signal);
        return "seeking";
      } catch (error) {
        if (isAbort(error)) throw error;
      }
    }
    const poster = await limit(() => posterFrame(video.posterUrl, height, signal), signal);
    for (const time of missing) store(time, poster);
    return "poster";
  };

  const clipPeaks: MediaReader["clipPeaks"] = async (url, range, buckets, signal) => {
    const key = `c|${url}|${range.from}|${range.to}|${buckets}`;
    const cached = peaks.get(key);
    if (cached !== undefined) return cached;
    const reader = await demux();
    try {
      const result = await limit(() => reader.audioPeaks(url, range.from, range.to, buckets, signal), signal);
      if (result !== null) peaks.set(key, result, result.length * PEAK_BUCKETS_BYTES);
      return result;
    } catch (error) {
      if (isAbort(error)) throw error;
      return null;
    }
  };

  const streamedMusicPeaks = async (url: string, duration: number, buckets: number, signal: AbortSignal) => {
    try {
      const reader = await demux();
      return await limit(() => reader.audioPeaks(url, 0, duration, buckets, signal), signal);
    } catch (error) {
      if (isAbort(error)) throw error;
      return null;
    }
  };

  const decodedMusicPeaks = async (url: string, duration: number, buckets: number, signal: AbortSignal) => {
    if (duration > DECODE_WHOLE_MUSIC_SECONDS) return null;
    try {
      const response = await fetchMedia(url, { signal });
      const buffer = await decodeAudio(await response.arrayBuffer());
      return peaksOf(channelsOf(buffer), buckets);
    } catch (error) {
      if (isAbort(error)) throw error;
      return null;
    }
  };

  const musicPeaks: MediaReader["musicPeaks"] = async (url, duration, buckets, signal) => {
    const key = `m|${url}|${buckets}`;
    const cached = peaks.get(key);
    if (cached !== undefined) return cached;
    const result =
      (await streamedMusicPeaks(url, duration, buckets, signal)) ??
      (await decodedMusicPeaks(url, duration, buckets, signal));
    if (result !== null) peaks.set(key, result, result.length * PEAK_BUCKETS_BYTES);
    return result;
  };

  return {
    keyframeAtOrBefore: async (url, time, signal) => {
      const reader = await demux();
      return limit(() => reader.keyframeAtOrBefore(url, time), signal);
    },
    hasAudio: async (url, signal) => {
      try {
        const reader = await demux();
        return await limit(() => reader.hasAudio(url), signal);
      } catch (error) {
        if (isAbort(error)) throw error;
        return null;
      }
    },
    filmstrip,
    clipPeaks,
    musicPeaks,
    dispose: () => {
      frames.clear();
      peaks.clear();
      void demuxer?.then(
        reader => reader.dispose(),
        () => undefined
      );
    },
  };
}
