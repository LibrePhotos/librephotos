import type { CompletePersonFace } from "../../api_client/faces/types";
import type { LightboxItem } from "../lightbox/lightbox.types";
import type { VideoStart } from "../lightbox/videoStart";
import { videoStartOf } from "../lightbox/videoStart";
import { isNamedPerson } from "./faceActionRules";
import type { FaceCell } from "./hooks/useVirtualizedGrid";

export type FaceItem = LightboxItem & Readonly<{ face: FaceCell; group: CompletePersonFace }>;

type PlaceInGroup = Readonly<{ current: number; total: number }>;

export const faceItemId = (faceId: number): string => `face:${faceId}`;

const itemIdOf = (face: FaceCell, group: CompletePersonFace): string =>
  face.isTemp ? `placeholder:${group.id}:${face.id}` : faceItemId(face.id);

function heldAtFace(face: FaceCell, group: CompletePersonFace): VideoStart | undefined {
  const start = videoStartOf(face.video_time, isNamedPerson(group) ? group.name : undefined);
  return start && { ...start, hold: true };
}

export function faceLightboxItems(groups: readonly CompletePersonFace[]): FaceItem[] {
  return groups.flatMap(group =>
    group.faces.map(face => ({
      id: itemIdOf(face, group),
      image_hash: face.photo_image_hash || face.photo || "",
      isTemp: face.isTemp,
      ...(typeof face.video_time === "number" ? { type: "video" } : {}),
      videoStart: heldAtFace(face, group),
      face,
      group,
    }))
  );
}

export function isFaceItem(item: LightboxItem): item is FaceItem {
  return "face" in item && "group" in item;
}

export function nextFaceItem(
  items: readonly FaceItem[],
  answeredId: string,
  pendingFaceIds: ReadonlySet<number>
): FaceItem | undefined {
  const at = items.findIndex(item => item.id === answeredId);
  if (at === -1) return undefined;
  const open = (item: FaceItem) => !item.isTemp && item.image_hash !== "" && !pendingFaceIds.has(item.face.id);
  return items.slice(at + 1).find(open) ?? items.slice(0, at).findLast(open);
}

export function placeInGroup(item: FaceItem): PlaceInGroup {
  return { current: item.group.faces.indexOf(item.face) + 1, total: item.group.faces.length };
}
