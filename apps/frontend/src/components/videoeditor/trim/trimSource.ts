import type { Photo } from "@librephotos/api-client";
import { mediaUrl } from "../../../api_client/media/mediaUrl";
import { convertedUrl, needsConversion } from "../../../util/videoPlayback";
import { mediaVersion } from "../../lightbox/useZoomOriginal";
import type { VideoFile } from "../media/mediaReader";
import { untrimmedVideoUrl } from "../playback/sources";
import type { TrimSource } from "../playback/trimPlayer";

export type TrimMedia = Readonly<{
  source: TrimSource;
  file: VideoFile;
  aspect: number;
  posterUrl: string;
}>;

export function trimMediaOf(photo: Photo): TrimMedia {
  const url = untrimmedVideoUrl(photo.image_hash);
  const converted = needsConversion(photo.video_playback_type);
  const posterUrl = `${mediaUrl.bigThumbnail(photo.image_hash)}${mediaVersion(0, photo)}`;
  const { width, height } = photo;
  const aspect = width !== null && height !== null && width > 0 && height > 0 ? width / height : 16 / 9;
  return {
    source: { url, convertedUrl: convertedUrl(url), startConverted: converted },
    file: { url, posterUrl, playable: !converted },
    aspect,
    posterUrl,
  };
}

export function fileNameOf(photo: Photo): string {
  return photo.image_path[0]?.split(/[\\/]/).pop() ?? "";
}
