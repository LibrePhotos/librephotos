import { useRouterState } from "@tanstack/react-router";
import { useMemo } from "react";
import { useFetchUserAlbumsQuery } from "../../api_client/albums/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks";
import type { SearchPageFilters } from "./searchFilter";
import { searchScope } from "./searchScope";

export function useSearchScope(): SearchPageFilters {
  const routeId = useRouterState({ select: state => state.matches.at(-1)?.routeId ?? "" });
  const id = useRouterState({
    select: state => {
      const params = state.matches.at(-1)?.params;
      return params && "id" in params ? params.id : undefined;
    },
  });
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const favoriteRating = user?.favorite_min_rating;
  const { data: albums } = useFetchUserAlbumsQuery();
  return useMemo(
    () =>
      searchScope(routeId, id, {
        favoriteRating,
        ownAlbum: album => albums === undefined || albums.some(own => own.id === album),
      }),
    [routeId, id, favoriteRating, albums]
  );
}
