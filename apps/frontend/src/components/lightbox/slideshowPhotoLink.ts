import { shareAddress } from "../../api_client/urls";
import { publicAlbumLink } from "../sharing/publicAlbum";

type Args = Readonly<{
  photoId: string;
  imageHash: string;
  isPublic: boolean;
  publicAlbumSlug?: string;
  currentUrl: string;
}>;

export function slideshowPhotoLink({ photoId, imageHash, isPublic, publicAlbumSlug, currentUrl }: Args): string {
  if (publicAlbumSlug) {
    return `${publicAlbumLink(publicAlbumSlug)}?photo=${encodeURIComponent(photoId)}`;
  }
  if (isPublic) {
    const url = new URL(currentUrl, shareAddress);
    url.searchParams.delete("slideshow");
    url.searchParams.set("photo", photoId);
    return url.toString();
  }
  return `${shareAddress}/photo/${encodeURIComponent(imageHash)}`;
}
