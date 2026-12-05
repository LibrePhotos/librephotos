import type { CompletePersonFace } from "../../api_client/faces/types";
import type { LightboxItem } from "../lightbox/lightbox.types";
import { videoStartOf } from "../lightbox/videoStart";
import { isNamedPerson } from "./faceActionRules";
import type { FaceCell } from "./hooks/useVirtualizedGrid";

export type FaceItem = LightboxItem & Readonly<{ face: FaceCell; group: CompletePersonFace }>;

export const faceItemId = (faceId: number): string => `face:${faceId}`;

const itemIdOf = (face: FaceCell, group: CompletePersonFace): string =>
  face.isTemp ? `placeholder:${group.id}:${face.id}` : faceItemId(face.id);

export function faceLightboxItems(groups: readonly CompletePersonFace[]): FaceItem[] {
  return groups.flatMap(group =>
    group.faces.map(face => ({
      id: itemIdOf(face, group),
      image_hash: face.photo_image_hash || face.photo || "",
      isTemp: face.isTemp,
      videoStart: videoStartOf(face.video_time, isNamedPerson(group) ? group.name : undefined),
      face,
      group,
    }))
  );
}

export function isFaceItem(item: LightboxItem): item is FaceItem {
  return "face" in item && "group" in item;
}
