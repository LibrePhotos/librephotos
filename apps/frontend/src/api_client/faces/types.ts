import type {
  PersonFace as ApiPersonFace,
  IncompletePersonFace,
  NamedPerson,
  SimpleUser,
} from "@librephotos/api-client";

/** A face on the dashboard: a face row, or a placeholder (`isTemp`) for one whose page is not loaded yet. */
export type PersonFace = ApiPersonFace & { isTemp?: boolean };
export type PersonFaceList = PersonFace[];

export type SharedName = Readonly<{ from: SimpleUser; existing: NamedPerson | null }>;

export type FaceGroup = IncompletePersonFace & { sharedName?: SharedName };

/** A person (or "Unknown - Other") with their faces, placeholders until the grid loads the page. */
export type CompletePersonFace = FaceGroup & { faces: PersonFaceList };
export type CompletePersonFaceList = CompletePersonFace[];
