import type { Person } from "../../api_client/albums/hooks/useFetchPeopleAlbumsQuery";
import { serverAddress } from "../../api_client/urls";

export const faceSource = (person: Pick<Person, "face_url"> | undefined): string | undefined =>
  person?.face_url ? `${serverAddress}${person.face_url}` : undefined;
