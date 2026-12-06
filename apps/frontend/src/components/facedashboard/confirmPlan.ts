import type { CompletePersonFace } from "../../api_client/faces/types";
import { canConfirmFace } from "./faceActionRules";
import type { FacesTab } from "./facesTab";
import type { FaceSelection } from "./hooks/useVirtualizedGrid";

export type ConfirmPlan = Readonly<{
  people: readonly Readonly<{ name: string; faceIds: readonly number[] }>[];
  confirmable: number;
  withoutName: number;
}>;

export const NOTHING_TO_CONFIRM: ConfirmPlan = { people: [], confirmable: 0, withoutName: 0 };

export function confirmPlan(
  selected: readonly FaceSelection[],
  groups: readonly CompletePersonFace[],
  tab: FacesTab
): ConfirmPlan {
  if (selected.length === 0) return NOTHING_TO_CONFIRM;
  const selectedIds = new Set(selected.map(face => face.face_id));
  const groupOfFace = new Map<number, CompletePersonFace>();
  const groupOfId = new Map<number, CompletePersonFace>();
  for (const group of groups) {
    groupOfId.set(group.id, group);
    for (const face of group.faces) {
      if (!face.isTemp && selectedIds.has(face.id)) groupOfFace.set(face.id, group);
    }
  }
  const people = new Map<string, number[]>();
  let withoutName = 0;
  for (const face of selected) {
    const group = groupOfFace.get(face.face_id) ?? groupOfId.get(face.group_id ?? -1);
    if (!group || !canConfirmFace(tab, group)) {
      withoutName += 1;
      continue;
    }
    const faceIds = people.get(group.name);
    if (faceIds) faceIds.push(face.face_id);
    else people.set(group.name, [face.face_id]);
  }
  return {
    people: Array.from(people, ([name, faceIds]) => ({ name, faceIds })),
    confirmable: selected.length - withoutName,
    withoutName,
  };
}
