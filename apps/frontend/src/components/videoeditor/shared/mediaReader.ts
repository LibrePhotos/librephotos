import type { MovieMedia } from "@librephotos/api-client";
import { mediaUrl } from "../../../api_client/media/mediaUrl";
import { needsConversion } from "../../../util/videoPlayback";
import { createMediaReader, type MediaReader, type VideoFile } from "../media/mediaReader";
import { untrimmedVideoUrl } from "../playback/sources";
import { clearPictureBitmaps } from "./pictureBitmap";

const RELEASE_DELAY_MS = 2000;

let shared: MediaReader | null = null;
let holders = 0;
let releaseTimer: ReturnType<typeof setTimeout> | null = null;

export function sharedMediaReader(): MediaReader {
  shared ??= createMediaReader();
  return shared;
}

export function retainSharedMediaReader(): () => void {
  holders += 1;
  if (releaseTimer !== null) clearTimeout(releaseTimer);
  releaseTimer = null;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders -= 1;
    if (holders > 0) return;
    releaseTimer = setTimeout(() => {
      releaseTimer = null;
      if (holders > 0) return;
      shared?.dispose();
      shared = null;
      clearPictureBitmaps();
    }, RELEASE_DELAY_MS);
  };
}

export function pictureUrlOf(media: Pick<MovieMedia, "image_hash" | "thumbnail_version">): string {
  return `${mediaUrl.bigThumbnail(media.image_hash)}?v=${media.thumbnail_version}`;
}

export function videoFileOf(media: Pick<MovieMedia, "image_hash" | "thumbnail_version" | "playback_type">): VideoFile {
  return {
    url: untrimmedVideoUrl(media.image_hash),
    posterUrl: pictureUrlOf(media),
    playable: !needsConversion(media.playback_type),
  };
}

export function frameAspectOf(media: Pick<MovieMedia, "width" | "height">): number {
  const { width, height } = media;
  return width !== null && height !== null && width > 0 && height > 0 ? width / height : 16 / 9;
}
