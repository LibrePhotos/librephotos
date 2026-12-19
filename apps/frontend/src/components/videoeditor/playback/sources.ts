import type { MovieMedia } from "@librephotos/api-client";
import { mediaUrl } from "../../../api_client/media/mediaUrl";
import { convertedUrl, needsConversion } from "../../../util/videoPlayback";

export type MediaUrls = Readonly<{
  video: (media: MovieMedia, converted: boolean) => string;
  picture: (media: MovieMedia) => string;
  startsConverted: (media: MovieMedia) => boolean;
}>;

export function untrimmedVideoUrl(imageHash: string): string {
  return `${mediaUrl.video(imageHash)}?untrimmed=1`;
}

export const movieMediaUrls: MediaUrls = {
  video: (media, converted) => {
    const url = untrimmedVideoUrl(media.image_hash);
    return converted ? convertedUrl(url) : url;
  },
  picture: media => `${mediaUrl.bigThumbnail(media.image_hash)}?v=${media.thumbnail_version}`,
  startsConverted: media => needsConversion(media.playback_type),
};
