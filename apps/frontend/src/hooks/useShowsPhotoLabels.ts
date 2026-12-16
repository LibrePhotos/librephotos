import { useCurrentUserSelfDetailsQuery } from "../api_client/user/hooks";
import { showsPhotoLabels } from "../util/photoLabels";

export function useShowsPhotoLabels(): boolean {
  const { data: user } = useCurrentUserSelfDetailsQuery();
  return showsPhotoLabels(user);
}
