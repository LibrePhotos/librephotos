import { useMemo } from "react";
import { useFetchPeopleAlbumsQuery } from "../../api_client/albums/hooks";

export function usePersonBirthDates(isPublic: boolean): ReadonlyMap<string, string> {
  const { data: knownPeople } = useFetchPeopleAlbumsQuery(isPublic);
  return useMemo(
    () => new Map((knownPeople ?? []).flatMap(person => (person.birth_date ? [[person.name, person.birth_date]] : []))),
    [knownPeople]
  );
}
