export type AudioRoute = Readonly<{ setGain: (gain: number) => void }>;

export type AudioRouter = Readonly<{
  route: (element: HTMLMediaElement) => AudioRoute | null;
  resume: () => Promise<void>;
  close: () => void;
}>;

export function createWebAudioRouter(): AudioRouter | null {
  const Context = typeof window === "undefined" ? undefined : window.AudioContext;
  if (Context === undefined) return null;
  let context: AudioContext;
  try {
    context = new Context();
  } catch {
    return null;
  }
  const routes = new WeakMap<HTMLMediaElement, AudioRoute>();
  return {
    route: element => {
      const known = routes.get(element);
      if (known !== undefined) return known;
      try {
        const gain = context.createGain();
        context.createMediaElementSource(element).connect(gain).connect(context.destination);
        const route: AudioRoute = { setGain: value => gain.gain.setTargetAtTime(value, context.currentTime, 0.015) };
        routes.set(element, route);
        return route;
      } catch {
        return null;
      }
    },
    resume: async () => {
      if (context.state === "suspended") await context.resume();
    },
    close: () => {
      void context.close().catch(() => undefined);
    },
  };
}

export type AudioMode = "elements" | "webaudio" | "limited";

export type Mixer = Readonly<{
  volume: (element: HTMLMediaElement, value: number) => void;
  prepare: (needed: boolean) => void;
  mode: (needed: boolean) => AudioMode;
  setMuted: (muted: boolean) => void;
  controllable: boolean;
  close: () => void;
}>;

export function createMixer(makeRouter: () => AudioRouter | null, controllable: boolean): Mixer {
  const routes = new Map<HTMLMediaElement, AudioRoute>();
  let router: AudioRouter | null = null;
  let tried = false;
  let muted = false;
  return {
    volume: (element, value) => {
      element.muted = muted;
      let route = routes.get(element);
      if (route === undefined && router !== null && (value > 1 || !controllable)) {
        route = router.route(element) ?? undefined;
        if (route !== undefined) routes.set(element, route);
      }
      if (route !== undefined) {
        if (controllable) element.volume = 1;
        route.setGain(value);
      } else if (controllable) {
        element.volume = Math.min(1, Math.max(0, value));
      }
    },
    prepare: needed => {
      if (router === null && !tried && (needed || !controllable)) {
        tried = true;
        router = makeRouter();
      }
      if (router !== null) void router.resume().catch(() => undefined);
    },
    mode: needed => (router !== null ? "webaudio" : needed || !controllable ? "limited" : "elements"),
    setMuted: value => {
      muted = value;
    },
    controllable,
    close: () => router?.close(),
  };
}
