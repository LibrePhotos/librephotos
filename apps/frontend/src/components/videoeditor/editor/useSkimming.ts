import { useMemo } from "react";
import type { MovieEngine } from "../playback/engine";

export type Skimming = Readonly<{
  show: (time: number, solo?: string) => void;
  stop: () => void;
  active: () => boolean;
  playheadTime: () => number;
  seek: (time: number) => void;
  release: () => void;
}>;

export function useSkimming(engine: MovieEngine): Skimming {
  return useMemo(() => {
    let held: number | null = null;
    return {
      show: (time, solo) => {
        if (engine.state.get().playing) return;
        held ??= engine.time.get();
        engine.seek(time, solo);
      },
      stop: () => {
        if (held === null) return;
        const back = held;
        held = null;
        engine.seek(back);
      },
      active: () => held !== null,
      playheadTime: () => held ?? engine.time.get(),
      seek: time => {
        held = null;
        engine.seek(time);
      },
      release: () => {
        held = null;
      },
    };
  }, [engine]);
}
