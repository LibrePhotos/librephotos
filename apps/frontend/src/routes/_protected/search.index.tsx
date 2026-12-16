import { createFileRoute } from "@tanstack/react-router";
import React from "react";
import { PhotoListView } from "../../components/photolist/PhotoListView";
import { SearchExplore } from "../../components/search/SearchExplore";
import { narrowsSearch, validateSearchPage } from "../../components/search/searchFilter";
import { useSearchNarrowing } from "../../components/search/useSearchNarrowing";
import { useSearchResults } from "../../components/search/useSearchResults";

// /search without words: the Explore page (people, places, things) until a filter is set, then the
// photos the filters find (/search/?camera=X-T5).
export const Route = createFileRoute("/_protected/search/")({
  component: SearchLanding,
  validateSearch: validateSearchPage,
});

function SearchLanding() {
  const { filters } = useSearchNarrowing();
  const list = useSearchResults("");
  return narrowsSearch(filters) ? <PhotoListView {...list} /> : <SearchExplore />;
}
