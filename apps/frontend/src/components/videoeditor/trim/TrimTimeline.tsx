import { useElementSize } from "@mantine/hooks";
import cx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { VideoFile } from "../media/mediaReader";
import type { TrimPlayer } from "../playback/trimPlayer";
import { Filmstrip } from "../shared/Filmstrip";
import { Waveform } from "../shared/Waveform";
import { formatPosition } from "../timeline/format";
import { TrimRuler } from "./TrimRuler";
import { cutStart, type TrimRange } from "./trimState";
import classes from "./TrimTimeline.module.css";

export type Edge = "start" | "end";

type Props = Readonly<{
  duration: number;
  range: TrimRange;
  keyframe: number | null;
  player: TrimPlayer;
  file: VideoFile;
  aspect: number;
  peaks: Float32Array | null;
  sound: boolean;
  compact: boolean;
  onMove: (edge: Edge, time: number) => void;
  onCommit: () => void;
  onNudge: (edge: Edge, time: number) => void;
}>;

const FRAME = 1 / 30;
const HANDLE = 12;
const WAVE_HEIGHT = 32;
const WAVE_GAP = 4;

type Drag = Readonly<{ kind: "edge"; edge: Edge; x: number; time: number } | { kind: "seek" }>;

function nudged(key: string, shift: boolean, time: number, duration: number): number | null {
  const step = shift ? 1 : FRAME;
  if (key === "ArrowLeft" || key === "ArrowDown") return time - step;
  if (key === "ArrowRight" || key === "ArrowUp") return time + step;
  if (key === "PageDown") return time - 10;
  if (key === "PageUp") return time + 10;
  if (key === "Home") return 0;
  if (key === "End") return duration;
  return null;
}

function usePlayhead(player: TrimPlayer, width: number, duration: number) {
  const playhead = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const place = () => {
      const element = playhead.current;
      if (element === null || !(duration > 0)) return;
      const x = (Math.min(duration, Math.max(0, player.time.get())) / duration) * width;
      element.style.transform = `translateX(${x}px)`;
    };
    place();
    return player.time.subscribe(place);
  }, [player, width, duration]);
  return playhead;
}

export function TrimTimeline(props: Props) {
  const { duration, range, keyframe, player, file, aspect, peaks, sound, compact, onMove, onCommit, onNudge } = props;
  const { t } = useTranslation();
  const { ref: sizeRef, width } = useElementSize();
  const playhead = usePlayhead(player, width, duration);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState<Edge | null>(null);
  const wave = !compact && sound;
  const stripHeight = compact ? 52 : wave ? 88 : 88 + WAVE_GAP + WAVE_HEIGHT;
  const hit = compact ? 44 : 24;
  const xOf = (time: number) => (duration > 0 ? (time / duration) * width : 0);
  const timeAt = (clientX: number, element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    return (Math.min(Math.max(0, clientX - box.left), box.width) / Math.max(1, box.width)) * duration;
  };

  const startSeek = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { kind: "seek" };
    player.pause();
    player.seek(timeAt(event.clientX, event.currentTarget));
  };
  const startEdge = (edge: Edge) => (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { kind: "edge", edge, x: event.clientX, time: range[edge] };
    setDragging(edge);
    player.pause();
    player.seek(range[edge]);
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (current === null) return;
    if (current.kind === "seek") {
      player.seek(timeAt(event.clientX, event.currentTarget));
      return;
    }
    event.stopPropagation();
    const time = current.time + ((event.clientX - current.x) / Math.max(1, width)) * duration;
    onMove(current.edge, time);
  };
  const end = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    drag.current = null;
    if (current?.kind === "edge") {
      event.stopPropagation();
      setDragging(null);
      onCommit();
    }
  };
  const keyDown = (edge: Edge) => (event: React.KeyboardEvent<HTMLDivElement>) => {
    const time = nudged(event.key, event.shiftKey, range[edge], duration);
    if (time === null) return;
    event.preventDefault();
    event.stopPropagation();
    onNudge(edge, time);
  };

  const startX = xOf(range.start);
  const endX = xOf(range.end);
  const prerollX = xOf(cutStart(range, keyframe, duration));
  const laneStyle = { height: stripHeight };
  const waveStyle = { height: WAVE_HEIGHT };
  const before = { left: 0, width: prerollX };
  const preroll = { left: prerollX, width: startX - prerollX };
  const after = { left: endX, right: 0 };
  const frame = { left: startX - HANDLE, width: endX - startX + 2 * HANDLE };
  const labelStyle = { left: dragging === "start" ? startX : endX };

  const handle = (edge: Edge) => {
    const center = edge === "start" ? startX - HANDLE / 2 : endX + HANDLE / 2;
    const position = { left: center - hit / 2, width: hit };
    return (
      <div
        role="slider"
        tabIndex={0}
        aria-label={edge === "start" ? t("trim.start") : t("trim.end")}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration * 100) / 100}
        aria-valuenow={Math.round(range[edge] * 100) / 100}
        aria-valuetext={formatPosition(range[edge])}
        className={classes.handle}
        data-edge={edge}
        style={position}
        onPointerDown={startEdge(edge)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={keyDown(edge)}
        onFocus={() => player.seek(range[edge])}
      />
    );
  };

  return (
    <div className={cx(classes.timeline, compact && classes.compact)}>
      {!compact && <TrimRuler duration={duration} width={width} onSeek={time => player.seek(time)} />}
      <div ref={sizeRef} className={classes.track} onPointerDown={startSeek} onPointerMove={move} onPointerUp={end}>
        <div className={classes.lane} style={laneStyle}>
          {width > 0 && (
            <Filmstrip
              source={{ kind: "video", video: file, aspect }}
              from={0}
              to={duration}
              width={width}
              height={stripHeight}
            />
          )}
        </div>
        {wave && (
          <div className={cx(classes.lane, classes.wave)} style={waveStyle}>
            {width > 0 && <Waveform peaks={peaks} from={0} to={1} width={width} height={WAVE_HEIGHT} />}
          </div>
        )}
        <div className={classes.dim} style={before} />
        {prerollX < startX - 0.5 && <div className={cx(classes.dim, classes.preroll)} style={preroll} />}
        <div className={classes.dim} style={after} />
        <div className={classes.selection} style={frame} />
        <div ref={playhead} className={classes.playhead} />
        {handle("start")}
        {handle("end")}
        {dragging && !compact && (
          <div className={classes.label} style={labelStyle}>
            {formatPosition(range[dragging])}
          </div>
        )}
      </div>
    </div>
  );
}
