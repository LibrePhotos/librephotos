import type { MovieClip, MovieMedia } from "@librephotos/api-client";
import { IconLoader2, IconPhoto, IconPhotoOff, IconVideo } from "@tabler/icons-react";
import cx from "clsx";
import { memo, useMemo, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { clipLength } from "../document/timeline";
import type { SourceStatus } from "../playback/engine";
import { Filmstrip, type FilmstripSource } from "../shared/Filmstrip";
import { frameAspectOf, pictureUrlOf, videoFileOf } from "../shared/mediaReader";
import { useSourcePeaks } from "../shared/usePeaks";
import { Waveform } from "../shared/Waveform";
import { clipName } from "./clipName";
import { formatLength } from "./format";
import type { Box } from "./geometry";
import classes from "./Timeline.module.css";

export type ClipItemProps = Readonly<{
  clip: MovieClip;
  index: number;
  media: MovieMedia | undefined;
  status: SourceStatus | undefined;
  box: Box;
  selected: boolean;
  focused: boolean;
  dragging: boolean;
  stripHeight: number;
  soundHeight: number;
  windowLeft: number;
  windowRight: number;
}>;

const DETAIL_WIDTH = 10;

function sourceOf(media: MovieMedia): FilmstripSource {
  const aspect = frameAspectOf(media);
  return media.type === "video"
    ? { kind: "video", video: videoFileOf(media), aspect }
    : { kind: "picture", url: pictureUrlOf(media), aspect };
}

function ClipSound({
  clip,
  media,
  width,
  height,
}: Readonly<{ clip: MovieClip; media: MovieMedia; width: number; height: number }>) {
  const video = clip.kind === "video" && media.has_audio;
  const duration = media.duration;
  const peaks = useSourcePeaks(video ? videoFileOf(media).url : null, video ? duration : null);
  if (clip.kind !== "video" || duration === null || duration <= 0) return null;
  return (
    <Waveform
      peaks={peaks}
      from={clip.start / duration}
      to={clip.end / duration}
      width={width}
      height={height}
      gain={clip.volume}
    />
  );
}

function ClipItemView({
  clip,
  index,
  media,
  status,
  box,
  selected,
  focused,
  dragging,
  stripHeight,
  soundHeight,
  windowLeft,
  windowRight,
}: ClipItemProps) {
  const { t } = useTranslation();
  const name = clipName(media);
  const fast = clip.kind === "video" && clip.speed !== 1 ? `${clip.speed}×` : null;
  const missing = media === undefined || !media.available || status === "missing" || status === "failed";
  const converting = status === "converting";
  const source = useMemo(() => (media === undefined ? null : sourceOf(media)), [media]);
  const width = Math.max(1, box.width - 2);
  const position: CSSProperties = { transform: `translateX(${box.left + 1}px)`, width };
  const poster: CSSProperties | undefined =
    media === undefined || missing ? undefined : { backgroundImage: `url("${pictureUrlOf(media)}")` };
  const length = clipLength(clip);
  const kindLabel = clip.kind === "video" ? t("movieEditor.video") : t("movieEditor.photo");
  const label = missing
    ? t("movieEditor.missingClip", { index: index + 1 })
    : [t("movieEditor.clipLabel", { index: index + 1, kind: kindLabel, length: formatLength(length) }), name, fast]
        .filter(part => part !== null)
        .join(", ");
  return (
    <div
      role="option"
      aria-selected={selected}
      aria-label={label}
      tabIndex={focused ? 0 : -1}
      data-clip-index={index}
      data-clip-id={clip.id}
      className={cx(classes.clip, clip.kind === "photo" && classes.photoClip, missing && classes.missingClip)}
      data-selected={selected || undefined}
      data-dragging={dragging || undefined}
      style={position}
    >
      <div className={classes.strip} style={poster} data-poster={poster === undefined ? undefined : true}>
        {source !== null && !missing && width >= DETAIL_WIDTH && (
          <Filmstrip
            source={source}
            from={clip.kind === "video" ? clip.start : 0}
            to={clip.kind === "video" ? clip.end : clip.duration}
            width={width}
            height={stripHeight}
            visibleLeft={windowLeft - box.left}
            visibleRight={windowRight - box.left}
          />
        )}
        <span className={classes.clipLabel}>
          {missing ? (
            <IconPhotoOff size={14} />
          ) : clip.kind === "video" ? (
            <IconVideo size={14} />
          ) : (
            <IconPhoto size={14} />
          )}
          {width > 70 && (missing ? t("movieEditor.missing") : formatLength(length))}
          {fast !== null && width > 100 && <span className={classes.speedBadge}>{fast}</span>}
          {name !== null && !missing && width > 170 && <span className={classes.clipName}>{name}</span>}
        </span>
        {converting && (
          <span className={classes.converting}>
            <IconLoader2 size={14} className={classes.spin} />
            {width > 110 && t("movieEditor.converting")}
          </span>
        )}
      </div>
      {soundHeight > 0 && (
        <div className={classes.sound} data-silent={media?.has_audio === false || undefined}>
          {media !== undefined && !missing && width >= DETAIL_WIDTH && (
            <ClipSound clip={clip} media={media} width={width} height={soundHeight} />
          )}
        </div>
      )}
    </div>
  );
}

export const ClipItem = memo(ClipItemView);
