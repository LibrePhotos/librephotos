import { useEffect, useState } from "react";
import { isAbort } from "../media/limit";
import { sharedMediaReader } from "../shared/mediaReader";

const DELAY_MS = 120;

type Found = Readonly<{ key: string; time: number | null }>;

export function useKeyframe(url: string, time: number, enabled: boolean): number | null {
  const [found, setFound] = useState<Found | null>(null);
  const key = `${url}|${time.toFixed(3)}`;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      sharedMediaReader()
        .keyframeAtOrBefore(url, time, controller.signal)
        .then(
          keyframe => setFound({ key, time: keyframe }),
          (error: unknown) => {
            if (!isAbort(error)) setFound({ key, time: null });
          }
        );
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, time, key, enabled]);
  return enabled && found !== null && found.key === key ? found.time : null;
}
