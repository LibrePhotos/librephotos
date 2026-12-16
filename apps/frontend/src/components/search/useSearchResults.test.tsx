/**
 * The search results with filters (#2259, #329): the filters from the URL go to the search,
 * a filter-only search selects all on the server with the same filters and every stacked photo,
 * a search with words selects the listed photos, and a filter the server refuses is explained
 * with a way out instead of a failed list.
 */
import {
  ApiError,
  type LibraryPreparation,
  type MediaType,
  type SearchFilters,
  type SearchSort,
} from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import type { PhotoListView } from "../photolist/PhotoListView";
import { useSearchResults } from "./useSearchResults";

type PhotoListViewProps = React.ComponentProps<typeof PhotoListView>;
type SearchUpdater = (prev: Record<string, unknown>) => Record<string, unknown>;

const stubs = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  navigate: vi.fn<(options: { to: string; search: SearchUpdater }) => Promise<void>>(),
  asked: [] as [string, MediaType | undefined, SearchFilters | undefined, SearchSort | undefined][],
  askedOptions: [] as unknown[],
  count: undefined as number | undefined,
  error: null as Error | null,
  props: undefined as PhotoListViewProps | undefined,
  preparation: undefined as LibraryPreparation | undefined,
  startRecognition: vi.fn<() => void>(),
  refetch: vi.fn<() => Promise<void>>(),
}));

vi.mock("@tanstack/react-router", () => ({
  // As the router does: the hooks read their params through `select`.
  useSearch: ({ select }: { select: (search: Record<string, unknown>) => unknown }) => select(stubs.search),
  useNavigate: () => stubs.navigate,
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { pathname: "/search" }, matches: [{ pathname: "/search" }] }),
  useRouter: () => ({ state: { location: { pathname: "/search" } } }),
}));
vi.mock("../../api_client/albums/hooks", () => {
  const empty = () => ({ data: [], isLoading: false, isError: false });
  return {
    useFetchUserAlbumsQuery: empty,
    useFetchPeopleAlbumsQuery: empty,
    useFetchPlacesAlbumsQuery: empty,
    useFetchThingsAlbumsQuery: empty,
    useFetchAutoAlbumsQuery: empty,
    useUserPlacesQuery: empty,
  };
});
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({
    data: { semantic_search_topk: 0, rating_mode: "favorite", favorite_min_rating: 4 },
  }),
}));
vi.mock("../../api_client/user/hooks", () => ({
  useCurrentUserSelfDetailsQuery: () => ({
    data: { semantic_search_topk: 0, rating_mode: "favorite", favorite_min_rating: 4 },
  }),
}));
vi.mock("../../api_client/user/hooks/usePhotoOrder", () => ({
  usePhotoOrder: () => ({ order: "newest", ready: true }),
}));
vi.mock("../../api_client/jobs/hooks", () => ({
  useLibraryPreparationQuery: () => ({ data: stubs.preparation }),
  useStartRecognitionMutation: () => ({ mutate: stubs.startRecognition, isPending: false }),
}));
vi.mock("../../api_client/search/hooks", () => ({
  useSearchPhotosQuery: (
    term: string,
    mediaType?: MediaType,
    filters?: SearchFilters,
    sort?: SearchSort,
    options?: unknown
  ) => {
    stubs.asked.push([term, mediaType, filters, sort]);
    stubs.askedOptions.push(options);
    return {
      data: stubs.error ? undefined : { photosFlat: [], photosGroupedByDate: [], count: stubs.count },
      isPending: false,
      isError: stubs.error !== null,
      isFetching: false,
      error: stubs.error,
      refetch: stubs.refetch,
    };
  },
}));

beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

afterEach(() => {
  stubs.search = {};
  stubs.asked = [];
  stubs.askedOptions = [];
  stubs.count = undefined;
  stubs.error = null;
  localStorage.clear();
  stubs.props = undefined;
  stubs.preparation = undefined;
  stubs.startRecognition.mockReset();
  stubs.refetch.mockReset();
  stubs.refetch.mockResolvedValue();
  stubs.navigate.mockReset();
});

// What a search route does with the hook.
function SearchPage({ term }: Readonly<{ term: string }>) {
  stubs.props = useSearchResults(term);
  return null;
}

async function renderView(term: string) {
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(<SearchPage term={term} />);
  });
  return { props: defined(stubs.props), unmount: () => act(async () => root.unmount()) };
}

describe("SearchResultsView", () => {
  it("searches by filters alone and selects all of them on the server", async () => {
    stubs.search = { media: "photos", camera: "X-T5", person: [3, 7], iso_min: "bad" };
    const { props, unmount } = await renderView("");

    expect(stubs.asked.at(-1)).toEqual(["", "photos", { camera: "X-T5", person: [3, 7] }, "newest"]);
    expect(props.title).toBe("Filtered photos");
    expect(props.photosetQuery).toEqual({
      camera: "X-T5",
      person: [3, 7],
      photo: true,
      show_all_stack_photos: true,
    });
    expect(props.emptyStateConfig?.title).toBe("No photos match these filters");
    await unmount();
  });

  it("selects the listed photos of a search with words", async () => {
    stubs.search = { camera: "X-T5" };
    const { props, unmount } = await renderView("beach");

    expect(props.title).toBe("Results for “beach”");
    expect(props.photosetQuery).toBeUndefined();
    expect(props.loading).toBe(false);
    await unmount();
  });

  it("asks for filters on the filter-only page without any", async () => {
    const { props, unmount } = await renderView("");

    expect(props.emptyStateConfig?.title).toBe("Choose filters");
    expect(props.loading).toBe(false);
    await unmount();
  });

  it("never lets a stored size sort search without words or filters", async () => {
    localStorage.setItem("lp:photoSort.search.v1", JSON.stringify("largest"));
    const { props, unmount } = await renderView("");

    expect(stubs.asked.at(-1)).toEqual(["", "all", {}, "largest"]);
    expect(stubs.askedOptions.at(-1)).toBeUndefined();
    expect(props.loading).toBe(false);
    expect(props.emptyStateConfig?.title).toBe("Choose filters");
    await unmount();
  });

  it("hands the page sort and the size sorted total to the list", async () => {
    localStorage.setItem("lp:photoSort.search.v1", JSON.stringify("smallest"));
    stubs.count = 1500;
    const { props, unmount } = await renderView("beach");

    expect(props.sort).toBe("smallest");
    expect(props.sortTotal).toBe(1500);
    await unmount();
  });

  it("explains a refused filter and clears every filter with the media type", async () => {
    stubs.search = { media: "videos", person: [99] };
    stubs.error = new ApiError(400, "/photos/searchlist/", "Bad Request", undefined, "Unknown person: 99.");
    const { props, unmount } = await renderView("");

    expect(props.error).toBeUndefined();
    expect(props.emptyStateConfig?.title).toBe("Search filter not applied");
    expect(props.emptyStateConfig?.description).toContain("Unknown person: 99.");

    await act(async () => defined(props.emptyStateConfig?.onAction)());
    const options = defined(stubs.navigate.mock.calls.at(-1))[0];
    expect(options.to).toBe(".");
    const next = options.search({ media: "videos", person: [99] });
    expect(defined(next).media).toBeUndefined();
    expect(defined(next).person).toBeUndefined();
    await unmount();
  });

  it("shows any other failure as a failed list", async () => {
    stubs.search = { camera: "X-T5" };
    stubs.error = new ApiError(500, "/photos/searchlist/", "Server Error");
    const { props, unmount } = await renderView("");

    expect(props.error).toBeDefined();
    await unmount();
  });

  it("says the photos are still being prepared instead of that there are none", async () => {
    stubs.preparation = {
      scan: { state: "idle", current: 0, target: 0, last_finished_job: "a" },
      folder_problem: null,
      recognition: { state: "running", current: 40, target: 200 },
      download: null,
    };
    const { props, unmount } = await renderView("beach");

    expect(props.emptyStateConfig?.title).toBe("Your photos are still being prepared");
    expect(props.emptyStateConfig?.description).toContain("40 of 200 photos");
    expect(props.emptyStateConfig?.onAction).toBeUndefined();
    await unmount();
  });

  it("keeps Clear filters and puts the preparation above it", async () => {
    stubs.search = { camera: "X-T5" };
    stubs.preparation = {
      scan: { state: "idle", current: 0, target: 0, last_finished_job: "a" },
      folder_problem: null,
      recognition: { state: "running", current: 40, target: 200 },
      download: null,
    };
    const { props, unmount } = await renderView("");

    expect(props.emptyStateConfig?.actionLabel).toBe(i18n.t("searchfilter.empty.action"));
    const filterBar = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <MantineProvider>{props.filterBar}</MantineProvider>
      </QueryClientProvider>
    );
    expect(filterBar).toContain("40 of 200 photos");
    await unmount();
  });

  it("asks again once the photos are prepared", async () => {
    const ready: LibraryPreparation = {
      scan: { state: "idle", current: 0, target: 0, last_finished_job: "a" },
      folder_problem: null,
      recognition: { state: "ready", current: 0, target: 0 },
      download: null,
    };
    stubs.preparation = { ...ready, recognition: { state: "running", current: 40, target: 200 } };
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<SearchPage term="beach" />));
    expect(stubs.refetch).not.toHaveBeenCalled();

    let answer = () => {};
    stubs.refetch.mockReturnValue(new Promise<void>(resolve => (answer = resolve)));
    stubs.preparation = ready;
    await act(async () => root.render(<SearchPage term="beach" />));
    expect(stubs.refetch).toHaveBeenCalledTimes(1);
    expect(stubs.props?.emptyStateConfig?.title).toBe("Your photos are still being prepared");

    await act(async () => answer());
    expect(stubs.props?.emptyStateConfig?.title).toBe(i18n.t("emptystate.search.title"));
    await act(async () => root.unmount());
  });

  it("downloads and recognises again when that failed", async () => {
    stubs.preparation = {
      scan: { state: "idle", current: 0, target: 0, last_finished_job: "a" },
      folder_problem: null,
      recognition: { state: "download_failed", current: 0, target: 0 },
      download: null,
    };
    const { props, unmount } = await renderView("beach");
    await act(async () => props.emptyStateConfig?.onAction?.());

    expect(stubs.startRecognition).toHaveBeenCalledTimes(1);
    await unmount();
  });
});
