import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertedVideoUrl, serverVideoConverting, tellVideoPlayed, videoPlayer, type FileEntry, type VideoPlayer } from "../ipc";
import { isLinux } from "../os";
import type { Conversion } from "./convertedVideo";

export type MissingPlayer = Extract<VideoPlayer, { state: "missing" | "incomplete" }>;
export type VideoPlayback =
  | { state: "native" }
  | { state: "looking" }
  | { state: "converted"; conversion: Conversion }
  | { state: "needs"; player: MissingPlayer }
  | { state: "serverConverting" }
  | { state: "failed" };

type Problem = "error" | "noPicture";

const MAX_CONVERSION_FAILURES = 1;

export function playbackWith(file: FileEntry, player: VideoPlayer, problem: Problem): VideoPlayback {
  switch (player.state) {
    case "ready":
      return {
        state: "converted",
        conversion: {
          seconds: player.seconds,
          url: (from, turn) => convertedVideoUrl(file, from, turn),
          tellPlayed: tellVideoPlayed,
        },
      };
    case "broken":
      return { state: problem === "noPicture" ? "native" : "failed" };
    default:
      return { state: "needs", player };
  }
}

export function useVideoPlayback(file: FileEntry) {
  const [playback, setPlayback] = useState<VideoPlayback>({ state: "native" });
  const [attempt, setAttempt] = useState(0);
  const problem = useRef<Problem | null>(null);
  const looks = useRef(0);
  const failures = useRef(0);
  useEffect(
    () => () => {
      looks.current++;
    },
    [],
  );

  const look = useCallback(
    async (found: Problem) => {
      const mine = ++looks.current;
      problem.current = found;
      const server = file.server?.full;
      if (found === "error" && server !== undefined && (await serverVideoConverting(server))) {
        if (mine === looks.current) setPlayback({ state: "serverConverting" });
        return;
      }
      const player = await videoPlayer(file).catch((): VideoPlayer => ({ state: "broken" }));
      if (mine === looks.current) setPlayback(playbackWith(file, player, found));
    },
    [file],
  );

  const onError = useCallback(() => {
    setPlayback({ state: "looking" });
    void look("error");
  }, [look]);

  const onLoadedMetadata = useCallback(
    (video: HTMLVideoElement) => {
      if (!isLinux || video.videoWidth > 0 || problem.current !== null) return;
      setPlayback({ state: "looking" });
      void look("noPicture");
    },
    [look],
  );

  const retry = useCallback(() => {
    if (playback.state === "needs") {
      setPlayback({ state: "looking" });
      void look(problem.current ?? "error");
      return;
    }
    problem.current = null;
    setAttempt(n => n + 1);
    setPlayback({ state: "native" });
  }, [look, playback.state]);

  const onConversionFailed = useCallback(() => {
    if (++failures.current > MAX_CONVERSION_FAILURES) {
      setPlayback({ state: "failed" });
      return;
    }
    setPlayback({ state: "looking" });
    void look(problem.current ?? "error");
  }, [look]);

  const needs = playback.state === "needs";
  useEffect(() => {
    if (!needs) return;
    const again = () => void look(problem.current ?? "error");
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [needs, look]);

  return useMemo(
    () => ({ playback, attempt, onError, onLoadedMetadata, onConversionFailed, retry }),
    [playback, attempt, onError, onLoadedMetadata, onConversionFailed, retry],
  );
}
