export type Conversion = {
  seconds: number | null;
  url(from: number, turn: string): string;
  tellPlayed(turn: string, bytes: number): Promise<void>;
};

const MIME = 'video/webm; codecs="vp8,vorbis"';
const AHEAD_S = 20;
const BEHIND_S = 20;
const TELL_BYTES = 512 * 1024;
const SEEK_PAUSE_MS = 150;
const LOOK_MS = 200;
const END_MARGIN_S = 0.5;
const FIRST_FRAME_S = 1;
export const OPEN_MS = 10_000;

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const settled = (buffer: SourceBuffer) =>
  new Promise<void>(resolve => {
    if (buffer.updating) buffer.addEventListener("updateend", () => resolve(), { once: true });
    else resolve();
  });

export function holds(ranges: TimeRanges, time: number): boolean {
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= time && time < ranges.end(i)) return true;
  }
  return false;
}

export function startFor(time: number, seconds: number | null): number {
  return seconds === null ? time : Math.max(0, Math.min(time, seconds - END_MARGIN_S));
}

export function playConverted(video: HTMLVideoElement, conversion: Conversion, onFailed: () => void): () => void {
  let turn = 0;
  let closed = false;
  let seekTimer: ReturnType<typeof setTimeout> | undefined;
  let opening: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | null = null;

  const fail = () => {
    if (closed) return;
    close();
    onFailed();
  };

  if (!("MediaSource" in globalThis) || !MediaSource.isTypeSupported(MIME)) {
    onFailed();
    return () => undefined;
  }
  const source = new MediaSource();
  const address = URL.createObjectURL(source);

  const convertFrom = async (buffer: SourceBuffer, start: number): Promise<boolean> => {
    const mine = ++turn;
    const current = () => !closed && mine === turn;
    request?.abort();
    const mineRequest = new AbortController();
    request = mineRequest;
    const name = crypto.randomUUID();
    const buffered = () => buffer.buffered;

    await settled(buffer);
    if (!current()) return true;
    if (source.readyState === "open") buffer.abort();
    if (buffered().length > 0) {
      buffer.remove(0, Infinity);
      await settled(buffer);
      if (!current()) return true;
    }
    buffer.timestampOffset = start;

    const response = await fetch(conversion.url(start, name), { signal: mineRequest.signal });
    if (!response.ok || !response.body) return false;
    const reader = response.body.getReader();
    let bytes = 0;
    let told = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (!current()) return true;
      if (done) break;
      if (buffered().length > 0 && video.currentTime - buffered().start(0) > 2 * BEHIND_S) {
        buffer.remove(0, video.currentTime - BEHIND_S);
        await settled(buffer);
        if (!current()) return true;
      }
      buffer.appendBuffer(value);
      await settled(buffer);
      if (!current()) return true;
      if (buffered().length > 0) {
        const first = buffered().start(0);
        if (first > video.currentTime && first - video.currentTime < FIRST_FRAME_S) video.currentTime = first;
      }
      bytes += value.byteLength;
      while (buffered().length > 0 && buffered().end(buffered().length - 1) - video.currentTime > AHEAD_S) {
        await pause(LOOK_MS);
        if (!current()) return true;
      }
      if (bytes - told >= TELL_BYTES) {
        told = bytes;
        await conversion.tellPlayed(name, bytes);
        if (!current()) return true;
      }
    }
    if (buffered().length === 0) return false;
    if (source.readyState === "open") source.endOfStream();
    return true;
  };

  const begin = async (buffer: SourceBuffer, start: number) => {
    const converting = convertFrom(buffer, start).catch(() => false);
    const mine = turn;
    if (!(await converting) && mine === turn) fail();
  };

  const opened = () => {
    clearTimeout(opening);
    const buffer = source.addSourceBuffer(MIME);
    if (conversion.seconds !== null) source.duration = conversion.seconds;
    void begin(buffer, 0);
    video.addEventListener("seeking", () => {
      clearTimeout(seekTimer);
      if (holds(buffer.buffered, video.currentTime)) return;
      seekTimer = setTimeout(() => {
        if (!closed && !holds(buffer.buffered, video.currentTime)) void begin(buffer, startFor(video.currentTime, conversion.seconds));
      }, SEEK_PAUSE_MS);
    }, { signal: listening.signal });
  };

  const listening = new AbortController();
  function close() {
    closed = true;
    clearTimeout(seekTimer);
    clearTimeout(opening);
    listening.abort();
    request?.abort();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(address);
  }

  source.addEventListener("sourceopen", opened, { once: true });
  opening = setTimeout(fail, OPEN_MS);
  video.src = address;
  return () => {
    if (!closed) close();
  };
}
