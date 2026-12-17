import type { MovieMedia } from "@librephotos/api-client";
import { mediaUrl } from "../../../api_client/media/mediaUrl";
import { needsConversion } from "../../../util/videoPlayback";
import { createMediaReader, type MediaReader, type VideoFile } from "../media/mediaReader";
import { untrimmedVideoUrl } from "../playback/sources";

let shared: MediaReader | null = null;

export function sharedMediaReader(): MediaReader {
  shared ??= createMediaReader();
  return shared;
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
