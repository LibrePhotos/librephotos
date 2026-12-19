import {
  AudioBufferSink,
  CanvasSink,
  EncodedPacketSink,
  Input,
  MP4,
  QTFF,
  UrlSource,
  type InputAudioTrack,
  type InputVideoTrack,
} from "mediabunny";
import { abortError } from "./limit";
import { addPeaks } from "./peaks";

const FORMATS = [MP4, QTFF];
const OPEN_INPUTS = 4;

type Opened = Readonly<{
  input: Input;
  video: Promise<InputVideoTrack | null>;
  audio: Promise<InputAudioTrack | null>;
}>;

export type DemuxReader = Readonly<{
  keyframeAtOrBefore: (url: string, time: number) => Promise<number | null>;
  canDecodeVideo: (url: string) => Promise<boolean>;
  hasAudio: (url: string) => Promise<boolean>;
  frames: (
    url: string,
    times: readonly number[],
    height: number,
    onFrame: (time: number, frame: ImageBitmap) => void,
    signal: AbortSignal
  ) => Promise<void>;
  audioPeaks: (
    url: string,
    from: number,
    to: number,
    buckets: number,
    signal: AbortSignal
  ) => Promise<Float32Array | null>;
  dispose: () => void;
}>;

function hasWebCodecsVideo(): boolean {
  return typeof globalThis.VideoDecoder === "function";
}

function hasWebCodecsAudio(): boolean {
  return typeof globalThis.AudioDecoder === "function";
}

export function createDemuxReader(fetchFn?: typeof fetch): DemuxReader {
  const opened = new Map<string, Opened>();

  const open = (url: string): Opened => {
    const known = opened.get(url);
    if (known !== undefined) {
      opened.delete(url);
      opened.set(url, known);
      return known;
    }
    const input = new Input({
      source: new UrlSource(url, { requestInit: { credentials: "include" }, fetchFn, getRetryDelay: () => null }),
      formats: FORMATS,
    });
    const entry: Opened = { input, video: input.getPrimaryVideoTrack(), audio: input.getPrimaryAudioTrack() };
    entry.video.catch(() => undefined);
    entry.audio.catch(() => undefined);
    opened.set(url, entry);
    for (const [oldUrl, old] of opened) {
      if (opened.size <= OPEN_INPUTS) break;
      opened.delete(oldUrl);
      old.input.dispose();
    }
    return entry;
  };

  const forget = (url: string) => {
    const entry = opened.get(url);
    if (entry === undefined) return;
    opened.delete(url);
    entry.input.dispose();
  };

  const keyframeAtOrBefore = async (url: string, time: number) => {
    const track = await open(url).video;
    if (track === null) return null;
    const packet = await new EncodedPacketSink(track).getKeyPacket(time, { metadataOnly: true });
    return packet === null ? null : packet.timestamp;
  };

  const canDecodeVideo = async (url: string) => {
    if (!hasWebCodecsVideo()) return false;
    const track = await open(url).video;
    return track !== null && (await track.canDecode());
  };

  const frames: DemuxReader["frames"] = async (url, times, height, onFrame, signal) => {
    const track = await open(url).video;
    if (track === null) return;
    const sink = new CanvasSink(track, { height });
    let index = 0;
    for await (const wrapped of sink.canvasesAtTimestamps(times)) {
      if (signal.aborted) throw abortError();
      const time = times[index];
      index += 1;
      if (wrapped === null || time === undefined) continue;
      onFrame(time, await createImageBitmap(wrapped.canvas));
    }
  };

  const audioPeaks: DemuxReader["audioPeaks"] = async (url, from, to, buckets, signal) => {
    if (!hasWebCodecsAudio()) return null;
    const track = await open(url).audio;
    if (track === null || !(await track.canDecode())) return null;
    const peaks = new Float32Array(buckets);
    for await (const wrapped of new AudioBufferSink(track).buffers(from, to)) {
      if (signal.aborted) throw abortError();
      addPeaks(peaks, wrapped.buffer, wrapped.timestamp, from, to);
    }
    return peaks;
  };

  return {
    keyframeAtOrBefore: (url, time) =>
      keyframeAtOrBefore(url, time).catch(error => (forget(url), Promise.reject(error))),
    canDecodeVideo: url => canDecodeVideo(url).catch(() => false),
    hasAudio: async url => (await open(url).audio) !== null,
    frames,
    audioPeaks,
    dispose: () => {
      for (const entry of opened.values()) entry.input.dispose();
      opened.clear();
    },
  };
}
