import type { CompletePersonFace } from "../../api_client/faces/types";
import { mediaUrl } from "../../api_client/media/mediaUrl";
import { isNamedPerson } from "./faceActionRules";
import { isSharedName } from "./sharedNameGroups";

/** A face crop's URL from the stored image's URL or path (only its file name counts). */
export function faceImageUrl(image: string): string {
  const fileName = image.split("/").at(-1) ?? "";
  return mediaUrl.face(fileName);
}

export function coverFaceUrl(group: CompletePersonFace, ownCover: string | undefined): string | undefined {
  if (!isNamedPerson(group) && !isSharedName(group)) return undefined;
  if (ownCover) return faceImageUrl(ownCover);
  // A placeholder has no image yet
  const image = group.faces[0]?.image;
  return image ? faceImageUrl(image) : undefined;
}
