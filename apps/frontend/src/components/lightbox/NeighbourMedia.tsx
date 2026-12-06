import { MediaDisplay, type MediaDisplayProps } from "./MediaDisplay";
import { usePictureVersion } from "./usePhotoRotation";

export function NeighbourMedia(props: Readonly<MediaDisplayProps>) {
  const version = usePictureVersion(props.image_hash);
  return <MediaDisplay {...props} imageCacheKey={version} />;
}
