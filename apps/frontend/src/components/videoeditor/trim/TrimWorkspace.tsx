import type { Photo, PhotoTrim } from "@librephotos/api-client";
import { Loader, Text } from "@mantine/core";
import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useEditorLeaveGuard } from "../../editor/shell/useEditorLeaveGuard";
import { useNewMovie } from "../../movies/useNewMovie";
import { useOpenShortcuts, useShortcutsOpened } from "../../shortcuts/shortcutsOverlay";
import { useSourcePeaks } from "../shared/usePeaks";
import { formatLength } from "../timeline/format";
import { RevertTrimModal, TrimConflictModal, UnsavedTrimModal } from "./TrimDialogs";
import classes from "./TrimEditor.module.css";
import { TrimInspector } from "./TrimInspector";
import { TrimPhonePanel } from "./TrimPhonePanel";
import { fileNameOf, trimMediaOf } from "./trimSource";
import {
  clampRange,
  isWhole,
  keptLength,
  sameRange,
  trimHistory,
  trimReducer,
  wholeVideo,
  type TrimRange,
} from "./trimState";
import { TrimTimeline, type Edge } from "./TrimTimeline";
import { TrimTopBar } from "./TrimTopBar";
import { TrimTransport } from "./TrimTransport";
import { useHasSound } from "./useHasSound";
import { useKeyframe } from "./useKeyframe";
import { useTrimKeys } from "./useTrimKeys";
import { useTrimLayout } from "./useTrimLayout";
import { useTrimPersistence } from "./useTrimPersistence";
import { useTrimPlayer } from "./useTrimPlayer";

type Props = Readonly<{ photo: Photo; trim: PhotoTrim; duration: number; onClose: () => void }>;

function savedRange(trim: PhotoTrim): TrimRange | null {
  return trim.start !== null && trim.end !== null ? { start: trim.start, end: trim.end, exact: trim.exact } : null;
}

function StageNote({ status }: Readonly<{ status: string }>) {
  const { t } = useTranslation();
  if (status === "ready") return null;
  return (
    <div className={classes.stageNote} role="status">
      {status === "failed" ? (
        <Text size="sm">{t("trim.failed")}</Text>
      ) : (
        <>
          <Loader size="sm" color="gray" />
          {status === "converting" && <Text size="sm">{t("trim.converting")}</Text>}
        </>
      )}
    </div>
  );
}

export function TrimWorkspace({ photo, trim, duration, onClose }: Props) {
  const layout = useTrimLayout();
  const compact = layout !== "desktop";
  const media = useMemo(() => trimMediaOf(photo), [photo]);
  const { player, state, attach } = useTrimPlayer(media.source);
  const [saved, setSaved] = useState<TrimRange | null>(() => savedRange(trim));
  const baseline = saved ?? wholeVideo(duration);
  const [history, dispatch] = useReducer(trimReducer, baseline, trimHistory);
  const [drag, setDrag] = useState<TrimRange | null>(null);
  const [muted, setMuted] = useState(false);
  const [revertAsked, setRevertAsked] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const range = drag ?? history.present;
  const present = history.present;
  const dirty = !sameRange(present, baseline);
  const guard = useEditorLeaveGuard(dirty, onClose);
  const newMovie = useNewMovie();
  const openShortcuts = useOpenShortcuts();
  const shortcutsOpened = useShortcutsOpened();
  const sound = useHasSound(media.file.url) !== false;
  const peaks = useSourcePeaks(compact || !sound ? null : media.file.url, duration);
  const keyframe = useKeyframe(media.file.url, range.start, !range.exact && media.file.playable);
  const kept = keptLength(range, keyframe, duration);
  const persistence = useTrimPersistence({
    photoId: photo.id,
    imageHash: photo.image_hash,
    baseVersion: trim.version,
    onSaved: setSaved,
    onLoaded: stored => {
      const range = savedRange(stored);
      setSaved(range);
      setDrag(null);
      dispatch({ type: "reset", range: range ?? wholeVideo(duration) });
    },
    onDone: onClose,
  });

  useEffect(() => {
    player.setRange(range.start, range.end);
  }, [player, range.start, range.end]);
  useEffect(() => player.setMuted(muted), [player, muted]);

  const set = (next: TrimRange) => dispatch({ type: "set", range: next });
  const moveEdge = (edge: Edge, time: number) => clampRange({ ...present, [edge]: time }, duration, edge);
  const onMove = (edge: Edge, time: number) => {
    const next = moveEdge(edge, time);
    setDrag(next);
    player.seek(next[edge]);
  };
  const onCommit = () => {
    if (drag) set(drag);
    setDrag(null);
  };
  const onNudge = (edge: Edge, time: number) => {
    const next = moveEdge(edge, time);
    set(next);
    player.seek(next[edge]);
  };
  const busy = persistence.saving || persistence.reverting;
  const save = (after?: () => void) => {
    if (busy) return;
    if (!isWhole(present, duration)) persistence.save(present, after);
    else if (saved !== null) persistence.revert(after);
    else (after ?? onClose)();
  };
  const startNewMovie = () => newMovie.start([{ id: photo.id, date: photo.exif_timestamp }]);
  useTrimKeys({
    player,
    setIn: () => set(moveEdge("start", player.time.get())),
    setOut: () => set(moveEdge("end", player.time.get())),
    toStart: () => player.seek(range.start),
    toEnd: () => player.seek(range.end),
    undo: () => dispatch({ type: "undo" }),
    redo: () => dispatch({ type: "redo" }),
    save: () => {
      if (dirty) save();
    },
    close: guard.requestClose,
    help: () => openShortcuts?.(),
    enabled: guard.question === null && !revertAsked && !persistence.conflictAsked && !shortcutsOpened,
  });

  const timeline = (
    <TrimTimeline
      duration={duration}
      range={range}
      keyframe={keyframe}
      player={player}
      file={media.file}
      aspect={media.aspect}
      peaks={sound ? peaks : null}
      sound={sound}
      compact={compact}
      onMove={onMove}
      onCommit={onCommit}
      onNudge={onNudge}
    />
  );
  const topBar = (
    <TrimTopBar
      fileName={fileNameOf(photo)}
      length={formatLength(duration)}
      compact={compact}
      canUndo={history.past.length > 0}
      canRedo={history.future.length > 0}
      onUndo={() => dispatch({ type: "undo" })}
      onRedo={() => dispatch({ type: "redo" })}
      trimmed={saved !== null}
      onRevert={() => setRevertAsked(true)}
      onNewMovie={startNewMovie}
      newMoviePending={newMovie.pending}
      dirty={dirty}
      saving={persistence.saving}
      onSave={() => save()}
      onClose={guard.requestClose}
    />
  );
  const poster = { backgroundImage: `url(${media.posterUrl})` };
  const video = (
    <div ref={stage} className={classes.stage} style={poster}>
      <div ref={attach} className={classes.video} />
      <StageNote status={state.status} />
    </div>
  );

  return (
    <>
      {compact ? (
        <div className={classes.phone} data-layout={layout} data-portrait={media.aspect < 1 || undefined}>
          {video}
          <div className={classes.side}>
            {topBar}
            <TrimPhonePanel
              player={player}
              playing={state.playing}
              muted={muted}
              sound={sound}
              onMute={() => setMuted(value => !value)}
              range={range}
              keyframe={keyframe}
              kept={kept}
              duration={duration}
              onExact={exact => set({ ...present, exact })}
              canUndo={history.past.length > 0}
              canRedo={history.future.length > 0}
              onUndo={() => dispatch({ type: "undo" })}
              onRedo={() => dispatch({ type: "redo" })}
              timeline={timeline}
            />
          </div>
        </div>
      ) : (
        <div className={classes.workspace}>
          {topBar}
          <div className={classes.main}>
            <div className={classes.viewer}>
              {video}
              <TrimTransport
                player={player}
                playing={state.playing}
                onToStart={() => player.seek(range.start)}
                onToEnd={() => player.seek(range.end)}
                onFullscreen={() => void stage.current?.requestFullscreen()}
              />
            </div>
            <TrimInspector
              range={range}
              duration={duration}
              keyframe={keyframe}
              kept={kept}
              onStart={time => set(moveEdge("start", time))}
              onEnd={time => set(moveEdge("end", time))}
              onExact={exact => set({ ...present, exact })}
              onReset={() => set(wholeVideo(duration, present.exact))}
              changed={!isWhole(present, duration)}
            />
          </div>
          <div className={classes.bottom}>{timeline}</div>
        </div>
      )}
      <UnsavedTrimModal
        opened={guard.question !== null}
        onKeep={guard.stay}
        onDiscard={guard.leave}
        onSave={() => save(guard.leave)}
        saving={persistence.saving}
      />
      <TrimConflictModal
        opened={persistence.conflictAsked}
        onLoad={persistence.loadStored}
        onReplace={persistence.overwrite}
        loading={persistence.loading}
      />
      <RevertTrimModal
        opened={revertAsked}
        onClose={() => setRevertAsked(false)}
        onConfirm={() => persistence.revert()}
        loading={persistence.reverting}
      />
    </>
  );
}
