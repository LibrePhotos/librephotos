import type { CompletePersonFace } from "../../api_client/faces/types";
import { canConfirmFace } from "./faceActionRules";
import type { FacesTab } from "./facesTab";
import type { FaceSelection } from "./hooks/useVirtualizedGrid";
import { groupFinder, isSharedName } from "./sharedNameGroups";
import type { SharedNameGroup } from "./sharedNameGroups";

export type ConfirmPlan = Readonly<{
  people: readonly Readonly<{ name: string; faceIds: readonly number[]; shared?: SharedNameGroup }>[];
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
  const groupOf = groupFinder(selected, groups);
  const people = new Map<string, { name: string; faceIds: number[]; shared?: SharedNameGroup }>();
  let withoutName = 0;
  for (const face of selected) {
    const group = groupOf(face);
    if (!group || !canConfirmFace(tab, group)) {
      withoutName += 1;
      continue;
    }
    const shared = isSharedName(group) ? group : undefined;
    const key = shared ? `shared ${shared.id}` : `own ${group.name}`;
    const person = people.get(key);
    if (person) person.faceIds.push(face.face_id);
    else people.set(key, { name: group.name, faceIds: [face.face_id], ...(shared && { shared }) });
  }
  return {
    people: [...people.values()],
    confirmable: selected.length - withoutName,
    withoutName,
  };
}
