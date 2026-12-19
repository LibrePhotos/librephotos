import { useCallback, useState } from "react";

export type MotionPlayback = "still" | "held" | "playing";

type Entry = { key: string | undefined; playback: MotionPlayback };

export function useMotionPhoto(slideKey: string | undefined) {
  const [entry, setEntry] = useState<Entry>({ key: slideKey, playback: "still" });
  if (entry.key !== slideKey) setEntry({ key: slideKey, playback: "still" });
  const playback: MotionPlayback = entry.key === slideKey ? entry.playback : "still";

  const toggle = useCallback(
    () => setEntry((e) => ({ key: slideKey, playback: e.key === slideKey && e.playback !== "still" ? "still" : "playing" })),
    [slideKey]
  );
  const hold = useCallback(
    () => setEntry((e) => (e.key === slideKey && e.playback === "playing" ? e : { key: slideKey, playback: "held" })),
    [slideKey]
  );
  const release = useCallback(
    () => setEntry((e) => (e.key === slideKey && e.playback === "held" ? { key: slideKey, playback: "still" } : e)),
    [slideKey]
  );
  const stop = useCallback(() => setEntry({ key: slideKey, playback: "still" }), [slideKey]);

  return { playback, playing: playback !== "still", toggle, hold, release, stop };
}
