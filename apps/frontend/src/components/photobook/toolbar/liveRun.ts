import type { PhotoBookDocument } from "@librephotos/api-client";
import type { Draft } from "../workspace/drafts";

export type LiveCommands = Readonly<{
  begin: () => void;
  preview: (change: (document: PhotoBookDocument) => PhotoBookDocument) => void;
  end: () => void;
  cancel: () => void;
}>;

export type LiveRun = Readonly<{
  live: (key: string, change: (document: PhotoBookDocument) => PhotoBookDocument) => void;
  commit: () => void;
  flush: () => void;
  cancel: () => void;
}>;

type Watched = Pick<EventTarget, "addEventListener" | "removeEventListener">;

export type RunOptions = Readonly<{
  idleMs?: number;
  register?: (draft: Draft) => () => void;
  events?: Watched | null;
}>;

const LIVE_IDLE_MS = 700;

const STEP_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);

const isStepKey = (event: KeyboardEvent) =>
  STEP_KEYS.has(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey;

const defaultEvents = (): Watched | null => (typeof window === "undefined" ? null : window);

export function liveRun(commands: LiveCommands, options: RunOptions = {}): LiveRun {
  const idleMs = options.idleMs ?? LIVE_IDLE_MS;
  const events = options.events === undefined ? defaultEvents() : options.events;
  let open = false;
  let key = "";
  let owner: EventTarget | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unregister: (() => void) | null = null;

  const stopWatching = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    owner = null;
    events?.removeEventListener("pointerdown", onPointerDown, true);
    events?.removeEventListener("keydown", onKeyDown, true);
  };
  const close = (finish: () => void) => {
    stopWatching();
    if (!open) return;
    open = false;
    unregister?.();
    unregister = null;
    finish();
  };
  const flush = () => close(commands.end);
  function onPointerDown() {
    flush();
  }
  function onKeyDown(event: Event) {
    if (event instanceof KeyboardEvent && event.target === owner && isStepKey(event)) return;
    flush();
  }
  const begin = (next: string) => {
    commands.begin();
    open = true;
    key = next;
    unregister = options.register?.({ dirty: () => open, settle: flush }) ?? null;
  };

  return {
    live: (next, change) => {
      stopWatching();
      if (open && key !== next) flush();
      if (!open) begin(next);
      commands.preview(change);
    },
    commit: () => {
      if (!open) return;
      stopWatching();
      timer = setTimeout(flush, idleMs);
      owner = typeof document === "undefined" ? null : document.activeElement;
      events?.addEventListener("pointerdown", onPointerDown, true);
      events?.addEventListener("keydown", onKeyDown, true);
    },
    flush,
    cancel: () => close(commands.cancel),
  };
}

const runs = new WeakMap<LiveCommands, LiveRun>();

export function editorRun(commands: LiveCommands, register: (draft: Draft) => () => void): LiveRun {
  const known = runs.get(commands);
  if (known !== undefined) return known;
  const run = liveRun(commands, { register });
  runs.set(commands, run);
  return run;
}
