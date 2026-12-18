import type { MovieDocument, MovieMediaMap } from "@librephotos/api-client";
import { useCallback, useSyncExternalStore } from "react";
import { clipIndexAt, type Timeline } from "../document/timeline";
import { useEditor } from "../editor/EditorContext";
import type { SourceStatus } from "../playback/engine";

export function missingAt(
  document: MovieDocument,
  timeline: Timeline,
  media: MovieMediaMap,
  sources: Readonly<Record<string, SourceStatus>>,
  time: number
): boolean {
  const clip = document.clips[clipIndexAt(timeline, time)];
  if (clip === undefined) return false;
  const status = sources[clip.photo_id];
  return media[clip.photo_id]?.available !== true || status === "missing" || status === "failed";
}

export function useMissingAtPlayhead(): boolean {
  const { engine, document, timeline, media } = useEditor();
  const subscribe = useCallback(
    (onChange: () => void) => {
      const stopTime = engine.time.subscribe(onChange);
      const stopState = engine.state.subscribe(onChange);
      return () => {
        stopTime();
        stopState();
      };
    },
    [engine]
  );
  const missing = useCallback(
    () => missingAt(document, timeline, media, engine.state.get().sources, engine.time.get()),
    [engine, document, timeline, media]
  );
  return useSyncExternalStore(subscribe, missing, missing);
}
