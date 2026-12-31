import type {
  FaceAnalysisMethod,
  IncompletePersonFaceListRequest,
  NameSuggestionListRequest,
  PersonFaceListRequest,
} from "@librephotos/api-client";
import { faceKeys } from "@librephotos/api-client";
import { useCallbackRef } from "@mantine/hooks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { queryClient } from "../../../api_client/api";
import type { CompletePersonFaceList, PersonFaceList } from "../../../api_client/faces";
import { fetchFaces, useFetchIncompleteFacesQuery, useFetchSharedNamesQuery } from "../../../api_client/faces";
import { uniqBy } from "../../../util/helpers";
import { useListFailure } from "../../common/useListFailure";
import { isUnknownGroup, type FacesPersonOrder, type FacesRouteOrder, type FacesTab } from "../facesTab";
import type { NamesFromOthers } from "../NamingGuide";
import { orderPeople } from "../personOrder";

/** Page size of the backend's face list endpoint (RegularResultsSetPagination). */
export const PAGE_SIZE = 100;

/** A page of a person's faces the grid shows: of the suggested, the labelled or the deleted faces. */
export type FaceGroupPage = {
  page: number;
  person: number;
  inferred: boolean;
  method: FaceAnalysisMethod;
  /** The Deleted tab's page (#127). */
  deleted: boolean;
};

/** The people list behind each kind of tab: labelled, suggested and deleted faces. */
type FacesListRequests = Readonly<Record<"labeled" | "inferred" | "deleted", IncompletePersonFaceListRequest>>;

/** The order the backend sorts by: the dashboard's older "person" order sorts by date. */
const serverOrder = (orderBy: FacesRouteOrder) => (orderBy === "person" ? "date" : orderBy);

function waitingNames(loading: boolean, names: CompletePersonFaceList | undefined): NamesFromOthers {
  if (loading) return "loading";
  return names && names.length > 0 ? "waiting" : "none";
}

// Custom hook to manage face data fetching
export function useFaceDataFetching(
  groups: FaceGroupPage[],
  activeTab: FacesTab,
  analysisMethod: FaceAnalysisMethod,
  orderBy: FacesRouteOrder,
  minConfidence: number,
  personOrder: FacesPersonOrder,
  /** Only the people of this group (#1126); the Unknown tab is not narrowed. */
  group: number | undefined,
  /** Only this person (a person page's "Review faces"); the Unknown tab is not narrowed either. */
  person?: number
) {
  const everyone = group === undefined && person === undefined;
  // Create params objects for API calls. Memoized: they key the cache entries the
  // page loader below reads and writes, and a fresh object on every render would
  // restart that loader on every render.
  const params = useMemo(
    (): FacesListRequests & { sharedNames: NameSuggestionListRequest } => ({
      labeled: { inferred: false, orderBy: serverOrder(orderBy), group },
      inferred: {
        inferred: true,
        method: analysisMethod,
        orderBy: serverOrder(orderBy),
        minConfidence,
        group,
        sharedNames: everyone,
      },
      // Every deleted face, by the person it had (#127)
      deleted: { inferred: false, orderBy: serverOrder(orderBy), deleted: true, group },
      sharedNames: { method: analysisMethod, minConfidence },
    }),
    [orderBy, analysisMethod, minConfidence, group, everyone]
  );

  // Fetch data for both labeled and inferred categories
  const { data: labeledFacesListUnfiltered = [], isFetching: fetchingLabeledFacesList } = useFetchIncompleteFacesQuery(
    params.labeled
  );

  const { data: inferredFacesListUnfiltered = [], isFetching: fetchingInferredFacesList } =
    useFetchIncompleteFacesQuery(params.inferred);

  const sharedNamesQuery = useFetchSharedNamesQuery(params.sharedNames, everyone);
  const sharedNames = everyone ? sharedNamesQuery.data : undefined;
  const namesFromOthers = waitingNames(everyone && sharedNamesQuery.isPending, sharedNames);
  const fetchingSuggestions = fetchingInferredFacesList || sharedNamesQuery.isFetching;

  const { data: deletedFacesListUnfiltered = [], isFetching: fetchingDeletedFacesList } = useFetchIncompleteFacesQuery(
    params.deleted
  );

  // Training, an added face or a person's rename invalidates the incomplete lists (a face
  // edit does not, see faceListCache), and the refetch replaces every face with a placeholder again. Nothing else tells the grid to reload the
  // pages it is showing, so the cells it already asked for would stay blank until
  // the user scrolls. Count the refetches and reload the visible pages on each one.
  const [listRefreshCount, setListRefreshCount] = useState(0);
  const wasFetchingLists = useRef(false);
  const isFetchingLists = fetchingLabeledFacesList || fetchingSuggestions || fetchingDeletedFacesList;
  useEffect(() => {
    if (wasFetchingLists.current && !isFetchingLists) {
      setListRefreshCount(count => count + 1);
    }
    wasFetchingLists.current = isFetchingLists;
  }, [isFetchingLists]);

  // Filter data by category - MEMOIZED to prevent recalculation on every render. The people are
  // ordered on copies (#764): the cached lists keep the server's name order.
  const lists = useMemo(() => {
    // A person's own groups: every person but Unknown, or only the one asked for
    const shown = (group: { id: number; name: string }) =>
      !isUnknownGroup(group) && (person === undefined || group.id === person);
    return {
      unknown: inferredFacesListUnfiltered.filter(isUnknownGroup),
      inferred: [...(sharedNames ?? []), ...orderPeople(inferredFacesListUnfiltered.filter(shown), personOrder)],
      labeled: orderPeople(labeledFacesListUnfiltered.filter(shown), personOrder),
      // The deleted faces of no one stay last, as the server sends them
      deleted: [
        ...orderPeople(deletedFacesListUnfiltered.filter(shown), personOrder),
        ...deletedFacesListUnfiltered.filter(isUnknownGroup),
      ],
    };
  }, [
    inferredFacesListUnfiltered,
    sharedNames,
    labeledFacesListUnfiltered,
    deletedFacesListUnfiltered,
    personOrder,
    person,
  ]);

  // Changes when the slots on the active tab change: a refetch (every face a placeholder again),
  // or a face edit (people and their face counts), but not when a page of faces lands. The grid
  // then asks again for the pages on screen, which the range it last reported may not hold.
  const activeList = lists[activeTab];
  const listsVersion = useMemo(
    () => `${listRefreshCount}|${activeList.map(person => `${person.id}:${person.faces.length}`).join(",")}`,
    [listRefreshCount, activeList]
  );

  const [viewerPages, requestViewerPages] = useState<FaceGroupPage[]>([]);
  const pages = useMemo(() => uniqBy([...viewerPages, ...groups], page => JSON.stringify(page)), [viewerPages, groups]);

  const isSharedPage = useCallbackRef(
    ({ person: id, inferred }: Omit<FaceGroupPage, "page">) =>
      inferred && sharedNames !== undefined && sharedNames.some(shared => shared.id === id)
  );

  const faceRequestOf = useCallback(
    (page: FaceGroupPage): PersonFaceListRequest => ({
      person: page.person || 0,
      page: page.page,
      inferred: page.inferred,
      orderBy: serverOrder(orderBy),
      minConfidence: page.inferred ? minConfidence : undefined,
      method: page.inferred ? page.method : undefined,
      deleted: page.deleted || undefined,
      suggestedName: isSharedPage(page) ? page.person : undefined,
      sharedNames: (page.inferred && everyone) || undefined,
    }),
    [orderBy, minConfidence, isSharedPage, everyone]
  );

  useEffect(() => {
    if (!pages.length) return undefined;

    let cancelled = false;

    (async () => {
      // TODO(sickelap): find a better way to do this
      for (const element of pages) {
        if (cancelled) return;

        const incompleteKey = isSharedPage(element)
          ? faceKeys.nameSuggestionList(params.sharedNames)
          : faceKeys.incompleteList(incompleteParamsOf(element, params));
        const person = queryClient
          .getQueryData<CompletePersonFaceList>(incompleteKey)
          ?.find(entry => entry.id === element.person);

        // The grid works the page numbers out from the face counts it was last
        // given. Moving faces back to "Unknown - Other" shrinks those counts, so
        // a page that was still queued can now sit past the end of the person, or
        // name a person that has no faces left at all. The backend answers that
        // with 404 "Invalid page", which the dashboard shows as an error.
        const pageStart = (element.page - 1) * PAGE_SIZE;
        if (!person || pageStart >= person.faces.length) {
          continue;
        }
        // Loaded already: a face edit keeps the faces it did not touch (faceListCache)
        if (!person.faces.slice(pageStart, pageStart + PAGE_SIZE).some(face => face.isTemp)) {
          continue;
        }
        // A face edit while the page loads moves the faces after it: the answer no longer fits
        const faceCountAsked = person.faces.length;

        try {
          const queryParams = faceRequestOf(element);

          // Fetch face data
          // TODO(sickelap): related to the above. optimize by using prefetchQuery and checking if data is already in cache
          const data = await queryClient.fetchQuery({
            queryKey: faceKeys.personFacePage(queryParams),
            queryFn: () => fetchFaces(queryParams),
          });

          if (cancelled) return;

          // Update cache with fetched data
          const incompleteData = queryClient.getQueryData<CompletePersonFaceList>(incompleteKey);

          const current = incompleteData?.find(entry => entry.id === element.person);
          if (incompleteData && current && current.faces.length === faceCountAsked) {
            const faces = current.faces.slice();
            data.slice(0, faces.length - pageStart).forEach((face, offset) => {
              faces[pageStart + offset] = { ...face, person: element.person };
            });
            queryClient.setQueryData(
              incompleteKey,
              incompleteData.map(entry => (entry === current ? { ...entry, faces } : entry))
            );
          }
        } catch (error) {
          console.error("Error fetching faces:", error);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pages, faceRequestOf, isSharedPage, params, listRefreshCount]);

  const facesOf = useCallback(
    async (page: Omit<FaceGroupPage, "page">, faceCount: number): Promise<PersonFaceList> => {
      const faces: PersonFaceList = [];
      const request = faceRequestOf({ ...page, page: 1 });
      for (let number = 1; (number - 1) * PAGE_SIZE < faceCount; number += 1) {
        const queryParams = { ...request, page: number };
        const data = await queryClient.fetchQuery({
          queryKey: faceKeys.personFacePage(queryParams),
          queryFn: () => fetchFaces(queryParams),
        });
        faces.push(...data);
      }
      return faces;
    },
    [faceRequestOf]
  );

  return {
    facesOf,
    requestViewerPages,
    lists,
    fetchingLabeledFacesList,
    fetchingInferredFacesList: fetchingSuggestions,
    fetchingDeletedFacesList,
    sharedNamesFailure: useListFailure(sharedNamesQuery),
    namesFromOthers,
    params,
    listsVersion,
  };
}

/** The people list a page belongs to: the deleted, the suggested or the labelled faces. */
function incompleteParamsOf(page: FaceGroupPage, params: FacesListRequests): IncompletePersonFaceListRequest {
  if (page.deleted) return params.deleted;
  return page.inferred ? params.inferred : params.labeled;
}
