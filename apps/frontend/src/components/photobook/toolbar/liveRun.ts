import type { PhotoBookDocument } from "@librephotos/api-client";

export type LiveCommands = Readonly<{
  begin: () => void;
  preview: (change: (document: PhotoBookDocument) => PhotoBookDocument) => void;
  end: () => void;
  cancel: () => void;
}>;

export type LiveRun = Readonly<{
  live: (change: (document: PhotoBookDocument) => PhotoBookDocument) => void;
  commit: () => void;
  flush: () => void;
  cancel: () => void;
}>;

export const LIVE_IDLE_MS = 700;

export function liveRun(commands: LiveCommands, idleMs = LIVE_IDLE_MS): LiveRun {
  let open = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stopTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const flush = () => {
    stopTimer();
    if (!open) return;
    open = false;
    commands.end();
  };
  return {
    live: change => {
      stopTimer();
      if (!open) {
        commands.begin();
        open = true;
      }
      commands.preview(change);
    },
    commit: () => {
      if (!open) return;
      stopTimer();
      timer = setTimeout(flush, idleMs);
    },
    flush,
    cancel: () => {
      stopTimer();
      if (!open) return;
      open = false;
      commands.cancel();
    },
  };
}
