import { useEffect, useEffectEvent, type RefObject } from "react";

const isBlocked = (error: unknown) => error instanceof DOMException && error.name === "NotAllowedError";

export function useAutoplay(
  videoRef: RefObject<HTMLVideoElement | null>,
  playing: boolean,
  ready: boolean,
  onBlocked: (() => void) | undefined
) {
  const reportBlocked = useEffectEvent(() => onBlocked?.());
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !ready) return;
    if (!playing) {
      video.pause();
      return;
    }
    let current = true;
    video.play().catch((error: unknown) => {
      if (current && isBlocked(error)) reportBlocked();
    });
    return () => {
      current = false;
    };
  }, [videoRef, playing, ready]);
}
