import type { NormalizedFaceBox, Photo, PhotoOcrBlock } from "@librephotos/api-client";
import React, { useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { mediaUrl } from "../../api_client/media/mediaUrl";
import { generatedCaptionOf, userCaptionOf } from "../../api_client/photos/captions";
import { convertedUrl, needsConversion } from "../../util/videoPlayback";
import { LazyPanoramaViewer } from "../panorama/LazyPanoramaViewer";
import { FaceDrawLayer } from "./FaceDrawLayer";
import { FaceOverlay } from "./FaceOverlay";
import type { FaceLocationType, FaceSpot } from "./lightbox.types";
import classes from "./MediaDisplay.module.css";
import { OcrTextOverlay } from "./OcrTextOverlay";
import type { OriginalZoomDetails, PixelSize } from "./originalZoom";
import { ResolutionChip } from "./ResolutionChip";
import { mediaVersion, useZoomOriginal } from "./useZoomOriginal";
import { VideoPlayer } from "./VideoPlayer";
import { VideoStartContext } from "./videoStart";

/**
 * The lightbox's photo fills the whole stage: the toolbar floats over its top on a gradient, and the
 * thumbnail strip over its bottom only while the pointer moves (ContentViewer.module.css).
 */
const LIGHTBOX_PHOTO_HEIGHT = "var(--lightbox-media-height, 100dvh)";
/**
 * The tallest a photo or video gets outside the lightbox (`fullHeight`). The
 * photo page sets `--page-media-max-height` to the height of its mat, so the
 * whole picture fits the window, portrait or landscape.
 */
const PAGE_MEDIA_MAX_HEIGHT = "var(--page-media-max-height, 70vh)";
/** The tallest a photo gets: the page's mat, or the whole stage in the lightbox. */
const PHOTO_MAX_HEIGHT = `var(--page-media-max-height, ${LIGHTBOX_PHOTO_HEIGHT})`;

/**
 * What MediaDisplay reads from the photo's details. The neighbouring slides and
 * public pages have none, and a test may give only the part it is about.
 */
export type MediaDisplayDetails = Partial<
  Pick<Photo, "captions_json" | "image_path" | "video_playback_type" | "trim">
> &
  OriginalZoomDetails;

/** What a screen reader says for the photo: its caption, else its file name. */
function describePhoto(photoDetails: MediaDisplayDetails | null | undefined): string {
  const caption = userCaptionOf(photoDetails?.captions_json) || generatedCaptionOf(photoDetails?.captions_json);
  if (caption?.trim()) return caption.trim();
  const path = photoDetails?.image_path?.[0];
  return typeof path === "string" ? (path.split(/[\\/]/).pop() ?? "") : "";
}

export type MediaDisplayProps = {
  id: string | undefined;
  image_hash?: string | undefined;
  isMainContent?: boolean;
  type: string;
  faceLocation: FaceLocationType;
  faceSpotlight?: boolean;
  videoFace?: FaceSpot;
  scale?: number;
  handleDragStart: (event: React.DragEvent) => void;
  fullHeight?: boolean;
  playing?: boolean;
  photoDetails?: MediaDisplayDetails | null;
  /** A public page: the server never converts for an anonymous visitor. */
  isPublic?: boolean;
  onSettled?: () => void;
  onPlaying?: () => void;
  onEnded?: () => void;
  /** The main video turned out not to play at all. */
  onUnplayable?: () => void;
  rotationAngle?: number;
  imageCacheKey?: number;
  turnedSinceDetails?: boolean;
  suppressRotationTransition?: boolean;
  onImageLoad?: () => void;
  ocrBlocks?: PhotoOcrBlock[];
  showOcrText?: boolean;
  /** Marking a face the detector missed: the photo becomes a drawing surface. */
  drawingFace?: boolean;
  onFaceDrawn?: (box: NormalizedFaceBox) => void;
  onCancelDrawFace?: () => void;
  /** Show the main photo, a photo sphere, in the 360° viewer instead of flat (#483). */
  panoramaActive?: boolean;
  /** The 360° viewer could not show it. */
  onPanoramaError?: () => void;
};

/** What a video or photo needs once the dispatcher has resolved the hash. */
type ResolvedProps = MediaDisplayProps & { mediaHash: string };

export function MediaDisplay(props: MediaDisplayProps) {
  // Use image_hash for media URLs (files are stored by hash), fallback to id
  const mediaHash = props.image_hash || props.id;
  if (!props.id || !mediaHash) return null;
  const currentType = props.isMainContent ? props.type : "photo";
  if (currentType === "video" || currentType === "embedded") {
    return <VideoMedia {...props} mediaHash={mediaHash} embedded={currentType === "embedded"} />;
  }
  return <PhotoMedia {...props} mediaHash={mediaHash} />;
}

function VideoMedia({
  mediaHash,
  embedded,
  isMainContent = false,
  fullHeight = false,
  playing = false,
  photoDetails,
  isPublic = false,
  onPlaying,
  onEnded,
  onUnplayable,
  videoFace,
}: ResolvedProps & { embedded: boolean }) {
  // Backend strips extension via fname.split(".")[0], so .mp4 suffix is safe
  // and helps the browser identify the content type for native playback.
  // The backend serves either the original file (via X-Accel-Redirect / FileResponse)
  // or a transcoded stream (StreamingHttpResponse): always with "Always
  // transcode videos" on, otherwise when asked with ?transcode=1 -- which is
  // done up front for a video this browser says it cannot play, and as a
  // fallback for one it turns out not to.
  const { t } = useTranslation();
  const videoStart = useContext(VideoStartContext);
  const trimmed = !embedded && Boolean(photoDetails?.trim);
  const version = trimmed ? mediaVersion(0, photoDetails) : "";
  const cutting = trimmed && photoDetails?.edit?.rendition === "pending";
  const originalUrl = `${mediaUrl.video(mediaHash)}${version}`;
  const exactCut = trimmed && photoDetails?.trim?.exact === true && photoDetails.edit?.rendition === "ready";
  const converted = !embedded && !exactCut && needsConversion(photoDetails?.video_playback_type);
  const videoUrl = embedded ? mediaUrl.embedded(mediaHash) : converted ? convertedUrl(originalUrl) : originalUrl;
  // Not on a public page: the server answers ?transcode=1 there with the same
  // original, so the retry could only fail again and blame a conversion that
  // never ran.
  const fallbackUrl = embedded || converted || isPublic ? undefined : convertedUrl(originalUrl);

  const player = (
    <VideoPlayer
      url={videoUrl}
      fallbackUrl={fallbackUrl}
      posterUrl={`${mediaUrl.bigThumbnail(mediaHash)}${version}`}
      mediaHash={mediaHash}
      // Outside the lightbox (the photo page) there is no box to fill: the video
      // keeps its own shape within the page's width, capped like the photo there. A
      // fixed box left bands around a landscape clip, and the stored width and
      // height cannot shape one, since they ignore a phone video's rotation.
      height={fullHeight ? "auto" : "100%"}
      maxHeight={fullHeight ? PAGE_MEDIA_MAX_HEIGHT : undefined}
      controls={isMainContent}
      playing={isMainContent && playing}
      onPlaying={isMainContent ? onPlaying : undefined}
      onEnded={isMainContent ? onEnded : undefined}
      onUnplayable={isMainContent ? onUnplayable : undefined}
      // A motion photo's clip is served as it is, never converted.
      convertible={!embedded}
      // Opened from a face in a later frame: the main video starts there (#2762).
      start={isMainContent ? videoStart : undefined}
      face={isMainContent ? videoFace : undefined}
    />
  );
  // In the lightbox the video fills its own box between the viewer's bars (.videoStage).
  const note = cutting && isMainContent && (
    <div className={classes.cuttingNote} role="status">
      {t("trim.cutting")}
    </div>
  );
  return fullHeight ? (
    <>
      {player}
      {note}
    </>
  ) : (
    <div className={classes.videoStage}>
      {player}
      {note}
    </div>
  );
}

/** The CSS that zooms, pans and turns the main photo; the overlays share it so they track it exactly. */
function mainMotion(props: ResolvedProps): { transition: string; transform: string } {
  if (!props.isMainContent) return { transition: "none", transform: "none" };
  const { rotationAngle = 0 } = props;
  return {
    transition: props.suppressRotationTransition ? "none" : "var(--lb-zoom-transition, transform 0.3s ease-out)",
    transform: `translate(var(--lb-x, 0px), var(--lb-y, 0px)) scale(var(--lb-scale, 1)) rotate(${rotationAngle}deg)`,
  };
}

function imageStyle(
  isMainContent: boolean,
  inLightbox: boolean,
  motion: { transition: string; transform: string }
): React.CSSProperties {
  return {
    ...motion,
    // Block display so the wrapper matches the image exactly — the
    // inline baseline gap would offset the overlays a few pixels.
    display: "block",
    // The photo page's mat sets the variable; the lightbox, a portal outside it, never has it.
    maxHeight: PHOTO_MAX_HEIGHT,
    maxWidth: "100%",
    // Edge to edge in the lightbox, as in Google Photos and Immich; a card on the photo page.
    borderRadius: inLightbox ? 0 : 8,
    opacity: isMainContent ? 1 : 0.9,
    willChange: isMainContent ? "transform" : "auto",
    WebkitTapHighlightColor: "transparent",
    boxShadow: isMainContent && !inLightbox ? "0 4px 16px var(--app-scrim-black-10)" : "none",
  };
}

function PhotoMedia(props: ResolvedProps) {
  const { mediaHash, isMainContent = false, scale = 1, imageCacheKey = 0, photoDetails } = props;
  const { t } = useTranslation();
  const image = useRef<HTMLImageElement>(null);
  const onSettled = isMainContent ? props.onSettled : undefined;
  useEffect(() => {
    if (image.current?.complete) onSettled?.();
  }, [onSettled]);
  // Natural pixel size of the loaded thumbnail: the face boxes are in its
  // pixels, it shapes the OCR overlay, and the original is loaded only when it
  // is bigger. Reset while a different image is loading; a swapped-in original
  // does not change it.
  const [naturalSize, setNaturalSize] = useState<PixelSize | null>(null);
  const mediaKey = `${mediaHash}-${imageCacheKey}`;
  useEffect(() => {
    setNaturalSize(null);
  }, [mediaKey]);

  const zoom = useZoomOriginal({
    mediaHash,
    imageCacheKey,
    turnedSinceDetails: props.turnedSinceDetails ?? false,
    details: photoDetails,
    isMainContent,
    isPublic: props.isPublic ?? false,
    thumbnailSize: naturalSize,
    magnified: scale > 1,
    drawingFace: props.drawingFace ?? false,
  });

  const name = describePhoto(photoDetails) || t("phototile.photo");
  if (isMainContent && props.panoramaActive) {
    return (
      <div className={classes.panorama}>
        <LazyPanoramaViewer src={zoom.panoramaSrc} label={name} onLoadFailed={props.onPanoramaError ?? (() => {})} />
      </div>
    );
  }

  const handleLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    if (!zoom.swapped) setNaturalSize({ width: naturalWidth, height: naturalHeight });
    if (isMainContent) props.onImageLoad?.();
    onSettled?.();
  };

  const motion = mainMotion(props);
  return (
    <div
      style={{
        position: "relative",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        height: props.fullHeight ? "100%" : LIGHTBOX_PHOTO_HEIGHT,
        borderRadius: props.fullHeight ? 8 : 0,
      }}
    >
      <div style={{ position: "relative" }}>
        <img
          ref={image}
          src={zoom.src}
          // The neighbouring slides get no details, so they are just "Photo".
          alt={name}
          loading="eager"
          onDragStart={props.handleDragStart}
          onLoad={handleLoad}
          onError={onSettled}
          style={imageStyle(isMainContent, !props.fullHeight, motion)}
        />
        {isMainContent && <PhotoOverlays {...props} motion={motion} naturalSize={naturalSize} />}
        {isMainContent && (
          <ResolutionChip
            state={zoom.chip}
            scale={scale}
            onRetry={zoom.retry}
            edited={zoom.edited}
            downloadUrl={zoom.downloadUrl}
          />
        )}
      </div>
    </div>
  );
}

/** What lies on the main photo: live text, the hovered face's box, or the face-drawing layer. */
function PhotoOverlays({
  ocrBlocks,
  showOcrText,
  faceLocation,
  faceSpotlight = false,
  drawingFace = false,
  onFaceDrawn,
  onCancelDrawFace,
  motion,
  naturalSize,
}: ResolvedProps & { motion: { transition: string; transform: string }; naturalSize: PixelSize | null }) {
  const layerStyle = { position: "absolute", inset: 0, ...motion, willChange: "transform" } as const;
  const faceLayerStyle = { ...layerStyle, pointerEvents: "none" } as const;
  const ocrShown = showOcrText && ocrBlocks && ocrBlocks.length > 0 && naturalSize && naturalSize.width > 0;
  return (
    <>
      {ocrShown && (
        <div style={layerStyle}>
          <OcrTextOverlay blocks={ocrBlocks} aspectRatio={naturalSize.height / naturalSize.width} />
        </div>
      )}
      {faceLocation && !drawingFace && naturalSize && (
        <div style={faceLayerStyle}>
          <FaceOverlay faceLocation={faceLocation} imageDimensions={naturalSize} spotlight={faceSpotlight} />
        </div>
      )}
      {drawingFace && onFaceDrawn && onCancelDrawFace && (
        <div style={layerStyle}>
          <FaceDrawLayer onCommit={onFaceDrawn} onCancel={onCancelDrawFace} />
        </div>
      )}
    </>
  );
}
