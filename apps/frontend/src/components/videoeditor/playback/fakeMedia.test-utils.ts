export type FakeMedia<E extends HTMLMediaElement> = Readonly<{
  element: E;
  advance: (seconds: number) => void;
  setReady: (state: number) => void;
  setSeeking: (seeking: boolean) => void;
  setDuration: (seconds: number) => void;
  setSeekable: (seekable: boolean) => void;
  fire: (type: string) => void;
  plays: () => number;
}>;

export function fakeMedia<E extends HTMLMediaElement>(element: E, controllableVolume = true): FakeMedia<E> {
  let currentTime = 0;
  let paused = true;
  let readyState = 4;
  let seeking = false;
  let duration = 100;
  let volume = 1;
  let canSeek = true;
  let plays = 0;
  Object.defineProperties(element, {
    currentTime: {
      get: () => currentTime,
      set: (value: number) => {
        currentTime = value;
      },
    },
    paused: { get: () => paused },
    readyState: { get: () => readyState },
    seeking: { get: () => seeking },
    videoWidth: { get: () => (readyState >= 2 ? 1920 : 0) },
    videoHeight: { get: () => (readyState >= 2 ? 1080 : 0) },
    duration: { get: () => duration },
    volume: {
      get: () => volume,
      set: (value: number) => {
        if (controllableVolume) volume = value;
      },
    },
    seekable: { get: () => ({ length: canSeek ? 1 : 0, start: () => 0, end: () => duration }) },
    play: {
      value: () => {
        paused = false;
        plays += 1;
        return Promise.resolve();
      },
    },
    pause: { value: () => (paused = true) },
    load: { value: () => undefined },
  });
  return {
    element,
    advance: seconds => {
      if (!paused) currentTime += seconds * element.playbackRate;
    },
    setReady: value => (readyState = value),
    setSeeking: value => (seeking = value),
    setDuration: value => (duration = value),
    setSeekable: value => (canSeek = value),
    fire: type => element.dispatchEvent(new Event(type)),
    plays: () => plays,
  };
}

export function fakeImage(): HTMLImageElement {
  const image = document.createElement("img");
  let loaded = true;
  Object.defineProperties(image, {
    complete: { get: () => loaded },
    naturalWidth: { get: () => (loaded ? 100 : 0) },
  });
  return image;
}

export type FakeFrames = Readonly<{
  now: () => number;
  requestFrame: (callback: () => void) => number;
  cancelFrame: (handle: number) => void;
  run: (seconds: number) => void;
}>;

export function fakeFrames(onAdvance: (seconds: number) => void): FakeFrames {
  let now = 1000;
  let pending: (() => void) | null = null;
  return {
    now: () => now,
    requestFrame: callback => {
      pending = callback;
      return 1;
    },
    cancelFrame: () => {
      pending = null;
    },
    run: seconds => {
      const steps = Math.round(seconds / 0.02);
      for (let i = 0; i < steps; i++) {
        now += 20;
        onAdvance(0.02);
        const callback = pending;
        pending = null;
        callback?.();
      }
    },
  };
}

export type FakeCanvas = Readonly<{ element: HTMLCanvasElement; drawn: () => readonly CanvasImageSource[] }>;

export function fakeCanvas(): FakeCanvas {
  const element = document.createElement("canvas");
  const drawn: CanvasImageSource[] = [];
  const context = {
    globalAlpha: 1,
    fillStyle: "",
    fillRect: () => undefined,
    drawImage: (source: CanvasImageSource) => drawn.push(source),
  };
  Object.defineProperty(element, "getContext", { value: () => context });
  return { element, drawn: () => drawn };
}
