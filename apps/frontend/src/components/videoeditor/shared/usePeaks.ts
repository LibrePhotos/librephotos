import { useEffect, useRef, useState } from "react";
import { isAbort } from "../media/limit";
import { sharedMediaReader } from "./mediaReader";
import { peakBuckets } from "./peaksLayout";

type Loaded = Readonly<{ key: string; peaks: Float32Array | null }>;

function usePeaksOf(key: string | null, load: (signal: AbortSignal) => Promise<Float32Array | null>) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
  });
  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    latestLoad.current(controller.signal).then(
      peaks => setLoaded({ key, peaks }),
      (error: unknown) => {
        if (!isAbort(error)) setLoaded({ key, peaks: null });
      }
    );
    return () => controller.abort();
  }, [key]);
  return loaded !== null && loaded.key === key ? loaded.peaks : null;
}

export function useSourcePeaks(url: string | null, duration: number | null): Float32Array | null {
  const buckets = peakBuckets(duration ?? 0);
  const key = url === null || buckets === 0 || duration === null ? null : `${url}|${buckets}`;
  return usePeaksOf(key, signal =>
    url === null || duration === null
      ? Promise.resolve(null)
      : sharedMediaReader().clipPeaks(url, { from: 0, to: duration }, buckets, signal)
  );
}

export function useMusicPeaks(url: string | null, duration: number | null): Float32Array | null {
  const buckets = peakBuckets(duration ?? 0);
  const key = url === null || buckets === 0 || duration === null ? null : `${url}|${buckets}`;
  return usePeaksOf(key, signal =>
    url === null || duration === null
      ? Promise.resolve(null)
      : sharedMediaReader().musicPeaks(url, duration, buckets, signal)
  );
}
