import type { CompletePersonFace, SharedName } from "../../api_client/faces/types";
import type { FaceSelection } from "./hooks/useVirtualizedGrid";

export type SharedNameGroup = CompletePersonFace & { sharedName: SharedName };

export const isSharedName = (group: CompletePersonFace): group is SharedNameGroup => group.sharedName !== undefined;

export const asksWhoItIs = (group: CompletePersonFace): boolean => Boolean(group.sharedName?.existing);

export type GroupOfFace = (face: FaceSelection) => CompletePersonFace | undefined;

export function groupFinder(selected: readonly FaceSelection[], groups: readonly CompletePersonFace[]): GroupOfFace {
  const selectedIds = new Set(selected.map(face => face.face_id));
  const groupOfFace = new Map<number, CompletePersonFace>();
  const groupOfId = new Map<number, CompletePersonFace>();
  for (const group of groups) {
    groupOfId.set(group.id, group);
    for (const face of group.faces) {
      if (!face.isTemp && selectedIds.has(face.id)) groupOfFace.set(face.id, group);
    }
  }
  return face => groupOfFace.get(face.face_id) ?? groupOfId.get(face.group_id ?? -1);
}

type SharedFaces = Readonly<{ group: SharedNameGroup; faceIds: readonly number[] }>;

export function splitBySharedName(
  selected: readonly FaceSelection[],
  groups: readonly CompletePersonFace[]
): Readonly<{ own: readonly number[]; shared: readonly SharedFaces[] }> {
  const find = groupFinder(selected, groups);
  const own: number[] = [];
  const shared = new Map<number, { group: SharedNameGroup; faceIds: number[] }>();
  for (const face of selected) {
    const group = find(face);
    if (!group || !isSharedName(group)) {
      own.push(face.face_id);
      continue;
    }
    const entry = shared.get(group.id) ?? { group, faceIds: [] };
    entry.faceIds.push(face.face_id);
    shared.set(group.id, entry);
  }
  return { own, shared: [...shared.values()] };
}

export function withChosenNames(
  groups: readonly CompletePersonFace[],
  chosen: ReadonlyMap<number, Readonly<{ name: string }>>
): CompletePersonFace[] {
  return groups.map(group => {
    const person = chosen.get(group.id);
    return person && group.sharedName
      ? { ...group, name: person.name, sharedName: { ...group.sharedName, existing: null } }
      : group;
  });
}
