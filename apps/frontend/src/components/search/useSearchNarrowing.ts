import { useNavigate, useRouter, useRouterState, useSearch } from "@tanstack/react-router";
import { useCallback } from "react";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks";
import { ratesWithStars } from "../../util/rating";
import { CLEARED_SEARCH_PAGE, validateSearchPage, type SearchPageFilters } from "./searchFilter";
import { useSearchScope } from "./useSearchScope";

const isSearchPage = (pathname: string): boolean => /^\/search(\/|$)/.test(pathname);

function pageFilters(search: Record<string, unknown>): SearchPageFilters {
  const { photo: _photo, ...filters } = validateSearchPage(search);
  return filters;
}

export function useSearchNarrowing() {
  const navigate = useNavigate();
  const router = useRouter();
  const onSearchPage = useRouterState({ select: state => isSearchPage(state.matches.at(-1)?.pathname ?? "") });
  const current = useSearch({ strict: false, select: pageFilters, structuralSharing: true });
  const scope = useSearchScope();
  const filters = onSearchPage ? current : scope;

  const change = useCallback(
    (patch: SearchPageFilters) => {
      const headedForSearch = isSearchPage(router.state.location.pathname);
      if (headedForSearch) void navigate({ to: ".", search: prev => ({ ...prev, ...patch }) });
      else void navigate({ to: "/search", search: { ...filters, ...patch } });
    },
    [navigate, router, filters]
  );
  const clear = useCallback(() => change(CLEARED_SEARCH_PAGE), [change]);

  return { filters, onSearchPage, change, clear };
}

export function useKeptSearch(): SearchPageFilters {
  const { filters, onSearchPage } = useSearchNarrowing();
  return onSearchPage ? { ...filters, similar_to: undefined } : {};
}

export function useFavoriteRating(): number | undefined {
  const { data: user } = useCurrentUserSelfDetailsQuery();
  if (!user || ratesWithStars(user)) return undefined;
  return user.favorite_min_rating;
}
