import { IconMusic, IconPlus } from "@tabler/icons-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { useEditor } from "../editor/EditorContext";
import { useMusicPeaks } from "../shared/usePeaks";
import { Waveform } from "../shared/Waveform";
import type { TimelineFrame } from "./frame";
import classes from "./Timeline.module.css";

export type MusicLaneProps = Readonly<{ frame: TimelineFrame; top: number; height: number; onAdd: () => void }>;

export function MusicLane({ frame, top, height, onAdd }: MusicLaneProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const { musicFile, musicUrl, document, timeline, selection } = editor;
  const music = document.music;
  const peaks = useMusicPeaks(musicUrl, musicFile?.duration ?? null);
  if (music === null || musicFile === null) {
    const addStyle: CSSProperties = { transform: `translate(${frame.origin}px, ${top}px)`, height };
    return (
      <button
        type="button"
        className={classes.addMusic}
        style={addStyle}
        onPointerDown={event => event.stopPropagation()}
        onClick={event => {
          event.stopPropagation();
          onAdd();
        }}
      >
        <IconPlus size={14} />
        {t("movieEditor.music")}
      </button>
    );
  }
  const playable = Math.max(0, Math.min(timeline.total, musicFile.duration - music.start));
  const width = Math.max(24, playable * frame.pps);
  const visibleLeft = Math.max(0, frame.windowLeft - frame.origin);
  const visibleRight = Math.min(width, frame.windowRight - frame.origin);
  const from = musicFile.duration > 0 ? (music.start + visibleLeft / frame.pps) / musicFile.duration : 0;
  const to = musicFile.duration > 0 ? (music.start + visibleRight / frame.pps) / musicFile.duration : 1;
  const barStyle: CSSProperties = { transform: `translate(${frame.origin}px, ${top}px)`, width, height };
  const selected = selection.kind === "music";
  return (
    <button
      type="button"
      className={classes.musicBar}
      data-selected={selected || undefined}
      style={barStyle}
      aria-label={t("movieEditor.musicLabel", { name: musicFile.name })}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation();
        editor.commands.select({ kind: "music" });
      }}
    >
      {visibleRight > visibleLeft && (
        <Waveform
          className={classes.musicWave}
          peaks={peaks}
          from={from}
          to={to}
          left={visibleLeft}
          width={visibleRight - visibleLeft}
          height={height - 2}
          gain={music.volume}
        />
      )}
      <span className={classes.musicLabel}>
        <IconMusic size={13} />
        {musicFile.name} · {Math.round(music.volume * 100)}%
      </span>
    </button>
  );
}
