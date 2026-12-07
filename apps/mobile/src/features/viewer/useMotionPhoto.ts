import { useCallback, useState } from "react";

export type MotionPlayback = "still" | "held" | "playing";

export function useMotionPhoto(slideKey: string | undefined) {
  const [entry, setEntry] = useState<{ key: string | undefined; playback: MotionPlayback }>({
    key: undefined,
    playback: "still",
  });
  const playback: MotionPlayback = entry.key === slideKey ? entry.playback : "still";

  const toggle = useCallback(
    () => setEntry({ key: slideKey, playback: playback === "still" ? "playing" : "still" }),
    [slideKey, playback]
  );
  const hold = useCallback(() => setEntry({ key: slideKey, playback: "held" }), [slideKey]);
  const release = useCallback(
    () => setEntry((e) => (e.key === slideKey && e.playback === "held" ? { key: slideKey, playback: "still" } : e)),
    [slideKey]
  );
  const stop = useCallback(() => setEntry({ key: slideKey, playback: "still" }), [slideKey]);

  return { playback, playing: playback !== "still", toggle, hold, release, stop };
}
