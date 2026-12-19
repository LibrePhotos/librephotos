import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holds, OPEN_MS, playConverted, startFor } from "./convertedVideo";

const MB = 1024 * 1024;

class Ranges {
  constructor(readonly all: [number, number][]) {}
  get length() {
    return this.all.length;
  }
  start(i: number) {
    return this.all[i]?.[0] ?? Number.NaN;
  }
  end(i: number) {
    return this.all[i]?.[1] ?? Number.NaN;
  }
}

class FakeBuffer extends EventTarget {
  updating = false;
  timestampOffset = 0;
  kept: [number, number][] = [];
  secondsPerAppend = 1;
  constructor(readonly source: FakeSource) {
    super();
  }
  get buffered() {
    return new Ranges(this.kept);
  }
  private update(change: () => void) {
    if (this.updating) throw new Error("InvalidStateError");
    this.updating = true;
    this.source.readyState = "open";
    queueMicrotask(() => {
      change();
      this.updating = false;
      this.dispatchEvent(new Event("updateend"));
    });
  }
  appendBuffer() {
    this.update(() => {
      const last = this.kept[0];
      if (last) last[1] += this.secondsPerAppend;
      else this.kept = [[this.timestampOffset, this.timestampOffset + this.secondsPerAppend]];
    });
  }
  remove(start: number, end: number) {
    this.update(() => {
      this.kept = this.kept.filter(([, e]) => e > end || start > 0).map(([s, e]) => [Math.max(s, end), e]);
    });
  }
  abort() {
    if (this.source.readyState !== "open") throw new Error("InvalidStateError");
  }
}

class FakeSource extends EventTarget {
  static supported = true;
  static last: FakeSource;
  static isTypeSupported = () => FakeSource.supported;
  readyState = "closed";
  duration = Number.NaN;
  ended = 0;
  buffer = new FakeBuffer(this);
  constructor() {
    super();
    FakeSource.last = this;
  }
  addSourceBuffer() {
    return this.buffer;
  }
  endOfStream() {
    this.readyState = "ended";
    this.ended++;
  }
  open() {
    this.readyState = "open";
    this.dispatchEvent(new Event("sourceopen"));
  }
}

class FakeVideo extends EventTarget {
  src = "";
  currentTime = 0;
  loads = 0;
  removeAttribute() {
    this.src = "";
  }
  load() {
    this.loads++;
  }
  seek(time: number) {
    this.currentTime = time;
    this.dispatchEvent(new Event("seeking"));
  }
}

type Request = { from: number; aborted: boolean; send(bytes: number): void; end(): void; breakOff(): void };

function setUp(seconds: number | null = 60) {
  const requests: Request[] = [];
  const told: number[] = [];
  vi.stubGlobal("fetch", (url: string, init: { signal: AbortSignal }) => {
    let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
    const body = new ReadableStream<Uint8Array>({ start: c => void (stream = c) });
    const request: Request = {
      from: Number(url),
      aborted: false,
      send: bytes => stream?.enqueue(new Uint8Array(bytes)),
      end: () => stream?.close(),
      breakOff: () => stream?.error(new Error("broken")),
    };
    init.signal.addEventListener("abort", () => {
      request.aborted = true;
      stream?.error(new DOMException("", "AbortError"));
    });
    requests.push(request);
    return Promise.resolve(new Response(body));
  });
  const element = new FakeVideo();
  const onFailed = vi.fn();
  const conversion = { seconds, url: (from: number) => String(from), tellPlayed: (_: string, bytes: number) => Promise.resolve(void told.push(bytes)) };
  const start = () => playConverted(asVideo(element), conversion, onFailed);
  return { requests, told, element, onFailed, start };
}

const isVideo = (value: EventTarget): value is HTMLVideoElement => "currentTime" in value && "load" in value;

function asVideo(element: FakeVideo): HTMLVideoElement {
  if (!isVideo(element)) throw new Error("not a video");
  return element;
}

const flush = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  FakeSource.supported = true;
  vi.stubGlobal("MediaSource", FakeSource);
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:converted");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("playConverted", () => {
  it("plays from the start to the end", async () => {
    const { requests, element, onFailed, start } = setUp();
    start();
    expect(element.src).toBe("blob:converted");
    FakeSource.last.open();
    await flush();
    expect(FakeSource.last.duration).toBe(60);
    expect(requests.map(r => r.from)).toEqual([0]);
    requests[0]?.send(10);
    await flush();
    requests[0]?.end();
    await flush();
    expect(FakeSource.last.ended).toBe(1);
    expect(onFailed).not.toHaveBeenCalled();
  });

  it("stops asking while enough is ready and goes on as the video plays", async () => {
    const { requests, told, element, start } = setUp();
    start();
    FakeSource.last.buffer.secondsPerAppend = 12;
    FakeSource.last.open();
    await flush();
    for (let i = 0; i < 4; i++) requests[0]?.send(MB);
    await flush(5000);
    expect(FakeSource.last.buffer.kept).toEqual([[0, 24]]);
    expect(told).toEqual([MB]);
    element.currentTime = 10;
    await flush(500);
    expect(FakeSource.last.buffer.kept).toEqual([[0, 36]]);
    expect(told).toEqual([MB, 2 * MB]);
  });

  it("seeks within what is ready without asking again, and elsewhere with one new request", async () => {
    const { requests, element, start } = setUp();
    start();
    FakeSource.last.open();
    await flush();
    requests[0]?.send(10);
    await flush();
    element.seek(0.5);
    await flush(1000);
    expect(requests).toHaveLength(1);
    for (const time of [20, 30, 41.5]) element.seek(time);
    await flush(1000);
    expect(requests.map(r => r.from)).toEqual([0, 41.5]);
    expect(requests[0]?.aborted).toBe(true);
    requests[1]?.send(10);
    await flush();
    expect(FakeSource.last.buffer.kept).toEqual([[41.5, 42.5]]);
  });

  it("can go back after the end", async () => {
    const { requests, element, onFailed, start } = setUp();
    start();
    FakeSource.last.open();
    await flush();
    element.seek(60);
    await flush(1000);
    expect(requests[1]?.from).toBe(59.5);
    requests[1]?.send(10);
    requests[1]?.end();
    await flush();
    expect(FakeSource.last.ended).toBe(1);
    element.seek(0);
    await flush(1000);
    expect(requests[2]?.from).toBe(0);
    requests[2]?.send(10);
    await flush();
    expect(FakeSource.last.buffer.kept).toEqual([[0, 1]]);
    expect(onFailed).not.toHaveBeenCalled();
  });

  it("ends its request when it is closed, and never again touches the video", async () => {
    const { requests, element, onFailed, start } = setUp();
    const stop = start();
    FakeSource.last.open();
    await flush();
    element.seek(30);
    stop();
    await flush(1000);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.aborted).toBe(true);
    expect(element.src).toBe("");
    expect(onFailed).not.toHaveBeenCalled();
    stop();
    expect(element.loads).toBe(1);
  });

  it("says once when the video never opens its source, and only then", async () => {
    const stuck = setUp();
    stuck.start();
    await flush(OPEN_MS - 1);
    expect(stuck.onFailed).not.toHaveBeenCalled();
    await flush(1);
    expect(stuck.onFailed).toHaveBeenCalledTimes(1);
    expect(stuck.requests).toHaveLength(0);
    expect(stuck.element.src).toBe("");
    await flush(OPEN_MS);
    expect(stuck.onFailed).toHaveBeenCalledTimes(1);

    const playing = setUp();
    playing.start();
    FakeSource.last.open();
    await flush(2 * OPEN_MS);
    expect(playing.onFailed).not.toHaveBeenCalled();

    const left = setUp();
    const stop = left.start();
    stop();
    await flush(2 * OPEN_MS);
    expect(left.onFailed).not.toHaveBeenCalled();
  });

  it("says once when nothing can be played", async () => {
    const broken = setUp();
    broken.start();
    FakeSource.last.open();
    await flush();
    broken.requests[0]?.breakOff();
    await flush();
    expect(broken.onFailed).toHaveBeenCalledTimes(1);

    const empty = setUp();
    empty.start();
    FakeSource.last.open();
    await flush();
    empty.requests[0]?.end();
    await flush();
    expect(empty.onFailed).toHaveBeenCalledTimes(1);

    FakeSource.supported = false;
    const unsupported = setUp();
    unsupported.start();
    expect(unsupported.onFailed).toHaveBeenCalledTimes(1);
  });
});

it("knows what is ready and where to start", () => {
  const ranges = new Ranges([[2, 4]]);
  expect([1.9, 2, 3.9, 4].map(t => holds(ranges, t))).toEqual([false, true, true, false]);
  expect([startFor(5, 10), startFor(10, 10), startFor(0.1, 0.2), startFor(7, null)]).toEqual([5, 9.5, 0, 7]);
});
