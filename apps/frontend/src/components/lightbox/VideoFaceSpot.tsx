import React, { useEffect, useState } from "react";
import type { RefObject } from "react";
import { FaceOverlay } from "./FaceOverlay";
import type { FaceSpot } from "./lightbox.types";
import classes from "./VideoFaceSpot.module.css";
import type { PixelRect, PixelSize } from "./videoFrame";
import { atFaceTime, contentBox, sameRect } from "./videoFrame";

type Props = Readonly<{
  videoRef: RefObject<HTMLVideoElement | null>;
  face: FaceSpot;
  posterUrl?: string;
}>;

type VideoView = Readonly<{ box: PixelRect | null; frame: PixelSize | null; atFace: boolean }>;

const VIDEO_EVENTS = ["loadedmetadata", "resize", "timeupdate", "seeking", "seeked", "play", "pause"] as const;

function viewOf(video: HTMLVideoElement, seconds: number | null, thumbnail: PixelSize | null): VideoView {
  const frame = seconds === null ? thumbnail : { width: video.videoWidth, height: video.videoHeight };
  const element = {
    left: video.offsetLeft,
    top: video.offsetTop,
    width: video.clientWidth,
    height: video.clientHeight,
  };
  const box = frame && video.readyState >= HTMLMediaElement.HAVE_METADATA ? contentBox(element, frame) : null;
  return { box, frame, atFace: atFaceTime(video.currentTime, seconds) };
}

function sameView(a: VideoView, b: VideoView): boolean {
  return (
    a.atFace === b.atFace &&
    sameRect(a.box, b.box) &&
    a.frame?.width === b.frame?.width &&
    a.frame?.height === b.frame?.height
  );
}

function useVideoView(
  videoRef: RefObject<HTMLVideoElement | null>,
  seconds: number | null,
  thumbnail: PixelSize | null
) {
  const [view, setView] = useState<VideoView>({ box: null, frame: null, atFace: false });
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const update = () => {
      const next = viewOf(video, seconds, thumbnail);
      setView(previous => (sameView(previous, next) ? previous : next));
    };
    update();
    VIDEO_EVENTS.forEach(name => video.addEventListener(name, update));
    const resizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resizes?.observe(video);
    return () => {
      VIDEO_EVENTS.forEach(name => video.removeEventListener(name, update));
      resizes?.disconnect();
    };
  }, [videoRef, seconds, thumbnail]);
  return view;
}

function useImageSize(url: string | undefined): PixelSize | null {
  const [loaded, setLoaded] = useState<Readonly<{ url: string; size: PixelSize }> | null>(null);
  useEffect(() => {
    if (!url) return;
    let current = true;
    const image = new Image();
    image.onload = () => {
      if (current) setLoaded({ url, size: { width: image.naturalWidth, height: image.naturalHeight } });
    };
    image.src = url;
    return () => {
      current = false;
    };
  }, [url]);
  return loaded !== null && loaded.url === url ? loaded.size : null;
}

export function VideoFaceSpot({ videoRef, face, posterUrl }: Props) {
  const thumbnail = useImageSize(face.seconds === null ? posterUrl : undefined);
  const view = useVideoView(videoRef, face.seconds, thumbnail);
  if (!view.box || !view.frame) return null;
  return (
    <div className={classes.content} style={view.box} data-shown={view.atFace || undefined} aria-hidden="true">
      <FaceOverlay faceLocation={face.box} imageDimensions={view.frame} spotlight />
    </div>
  );
}
