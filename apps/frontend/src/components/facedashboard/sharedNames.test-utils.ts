import type { NamedPerson } from "@librephotos/api-client";
import type { PersonFace } from "../../api_client/faces/types";
import type { SharedNameGroup } from "./sharedNameGroups";

const sharedFace = (id: number, person: number): PersonFace => ({
  id,
  image: `/media/faces/${id}.jpg`,
  face_url: `/media/faces/${id}.jpg`,
  photo: `p${id}`,
  person,
});

export function sharedGroup(
  id: number,
  name: string,
  count: number,
  existing: NamedPerson | null = null
): SharedNameGroup {
  const faces = Array.from({ length: count }, (_unused, index) => sharedFace(id * 1000 + index, id));
  const from = { id: 1, username: "anna", first_name: "Anna", last_name: "Keller" };
  return { id, name, kind: "SHARED_NAME", face_count: count, faces, sharedName: { from, existing } };
}
