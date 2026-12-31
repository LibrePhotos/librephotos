import { UNKNOWN_PERSON_NAME, type endpoints, type IncompletePersonFace } from "@librephotos/api-client";

export const FACE_TABS = ["inferred", "unknown", "labeled", "deleted"] as const;
export type FaceTab = (typeof FACE_TABS)[number];

export function isFaceTab(value: unknown): value is FaceTab {
  return typeof value === "string" && FACE_TABS.some((tab) => tab === value);
}

export const SUGGESTION_METHOD = "clustering" as const;
export const SUGGESTION_MIN_CONFIDENCE = 0.7;
export const SUGGESTION_VIEW = { analysisMethod: SUGGESTION_METHOD, minConfidence: SUGGESTION_MIN_CONFIDENCE } as const;

export type FaceGroup = Pick<IncompletePersonFace, "id" | "name" | "kind" | "face_count">;

type FaceListParams = NonNullable<Parameters<typeof endpoints.fetchFaces>[1]>;
type GroupListParams = NonNullable<Parameters<typeof endpoints.fetchIncompleteFaces>[1]>;

export function isUnknownGroup(group: Pick<FaceGroup, "name">): boolean {
  return group.name === UNKNOWN_PERSON_NAME;
}

export function isNamedPerson(group: Pick<FaceGroup, "kind">): boolean {
  return group.kind === "USER";
}

export function groupListParams(tab: FaceTab): GroupListParams | null {
  switch (tab) {
    case "inferred":
      return { inferred: true, ...SUGGESTION_VIEW, sharedNames: true };
    case "labeled":
      return { inferred: false };
    case "deleted":
      return { deleted: true };
    case "unknown":
      return null;
  }
}

export function faceListParams(tab: FaceTab, person: number): Omit<FaceListParams, "page"> {
  switch (tab) {
    case "inferred":
      return { person, inferred: true, ...SUGGESTION_VIEW, sharedNames: true };
    case "unknown":
      return { person: 0, inferred: true, ...SUGGESTION_VIEW, sharedNames: true };
    case "labeled":
      return { person, inferred: false };
    case "deleted":
      return { person, deleted: true };
  }
}

export function sharedNameFaceParams(suggestedName: number): Omit<FaceListParams, "page"> {
  return { suggestedName, inferred: true, orderBy: "newest", ...SUGGESTION_VIEW };
}

export function groupsShown(tab: FaceTab, groups: readonly FaceGroup[]): FaceGroup[] {
  if (tab === "deleted") return groups.filter((group) => group.face_count > 0);
  return groups.filter((group) => group.face_count > 0 && !isUnknownGroup(group));
}

export type FaceAnswers = {
  confirmAs: string | null;
  reject: "person" | "cluster" | null;
  naming: boolean;
  remove: boolean;
  restore: boolean;
};

export function answersFor(tab: FaceTab, group: FaceGroup | null): FaceAnswers {
  if (tab === "deleted") return { confirmAs: null, reject: null, naming: false, remove: false, restore: true };
  if (!group || isUnknownGroup(group)) return { confirmAs: null, reject: null, naming: true, remove: true, restore: false };
  const named = isNamedPerson(group);
  return {
    confirmAs: tab === "inferred" && named ? group.name : null,
    reject: named ? "person" : group.kind === "CLUSTER" ? "cluster" : null,
    naming: true,
    remove: true,
    restore: false,
  };
}

export type FaceTabCounts = Partial<Record<FaceTab, number>>;

function sumFaces(groups: readonly FaceGroup[]): number {
  return groups.reduce((sum, group) => sum + group.face_count, 0);
}

export function faceTabCounts(lists: Partial<Record<"inferred" | "labeled" | "deleted", readonly FaceGroup[]>>): FaceTabCounts {
  const counts: FaceTabCounts = {};
  if (lists.inferred) {
    counts.inferred = sumFaces(groupsShown("inferred", lists.inferred));
    counts.unknown = sumFaces(lists.inferred.filter(isUnknownGroup));
  }
  if (lists.labeled) counts.labeled = sumFaces(groupsShown("labeled", lists.labeled));
  if (lists.deleted) counts.deleted = sumFaces(groupsShown("deleted", lists.deleted));
  return counts;
}

export function isNameless(group: Pick<FaceGroup, "kind" | "name">): boolean {
  return !isNamedPerson(group) || isUnknownGroup(group);
}
