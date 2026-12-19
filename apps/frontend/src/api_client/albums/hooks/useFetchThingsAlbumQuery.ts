import { endpoints, photoGridKeys } from "@librephotos/api-client";
import type { ThingAlbum } from "@librephotos/api-client";
import { useQuery } from "@tanstack/react-query";
import { withOrderedGroups } from "../../../util/photoOrder";
import { apiClient } from "../../api";
import { usePhotoOrderSelect } from "../../user/hooks/usePhotoOrder";

// The thing's days in the user's photo order (#2712).
export const useFetchThingsAlbumQuery = (id: string) => {
  const { select, ready } = usePhotoOrderSelect<ThingAlbum>(withOrderedGroups);
  return useQuery({
    queryKey: photoGridKeys.thingsAlbum(id, "all"),
    queryFn: () => endpoints.fetchThingAlbum(apiClient, id),
    enabled: !!id && ready,
    select,
  });
};
