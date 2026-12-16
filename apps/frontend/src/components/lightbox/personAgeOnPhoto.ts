import type { PhotoPerson } from "@librephotos/api-client";
import { parsePhotoTimestamp } from "../../util/dateUtils";
import { ageAt, type Age } from "../album/personAge";

export function ageOnPhoto(birthDate: string | null | undefined, takenAt: string | null | undefined): Age | null {
  if (!birthDate || !takenAt) return null;
  const taken = parsePhotoTimestamp(takenAt);
  return taken.isValid ? ageAt(birthDate, taken) : null;
}

export type PersonAge = Readonly<{ name: string; age: Age }>;

export function agesOnPhoto(
  people: readonly Pick<PhotoPerson, "name">[],
  birthDates: ReadonlyMap<string, string>,
  takenAt: string | null | undefined
): PersonAge[] {
  const names = [...new Set(people.map(person => person.name))];
  return names.flatMap(name => {
    const age = ageOnPhoto(birthDates.get(name), takenAt);
    return age ? [{ name, age }] : [];
  });
}
