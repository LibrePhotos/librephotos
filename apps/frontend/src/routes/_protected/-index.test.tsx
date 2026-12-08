/**
 * The main timeline "/" and its filter (issue #2130).
 *
 * The URL's filter params override the user's saved default key by key, the
 * date-album queries get the resolved filter, and select-all carries the same
 * filter: "select all, then delete" must never reach the screenshots the
 * timeline hides. The timeline waits for the saved default before fetching.
 *
 * The leading "-" keeps the TanStack router plugin from treating this file as a route.
 */
import type { UseNavigateResult } from "@tanstack/react-router";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { useDateAlbumDayPages, useFetchDateAlbumsQuery } from "../../api_client/albums/hooks";
import type { useSaveDefaultTimelineFilterMutation } from "../../api_client/user/hooks";
import type { PhotoListView } from "../../components/photolist/PhotoListView";
import { TimelineFilterPopover } from "../../components/photolist/TimelineFilterPopover";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";

type ListArgs = Parameters<typeof useFetchDateAlbumsQuery>;
type DayArgs = Parameters<typeof useDateAlbumDayPages>;
type PhotoListViewProps = React.ComponentProps<typeof PhotoListView>;
type SaveDefaultRequest = Parameters<ReturnType<typeof useSaveDefaultTimelineFilterMutation>["mutate"]>[0];
/** The callbacks the timeline hands the save mutation, as these tests invoke them. */
type SaveDefaultCallbacks = { onSuccess: () => void };

const stubs = vi.hoisted(() => ({
  component: undefined as React.ComponentType | undefined,
  search: {} as Record<string, unknown>,
  user: undefined as
    | {
        id: number;
        photo_count?: number;
        default_timeline_filter: Record<string, unknown>;
        show_memories_in_timeline?: boolean;
      }
    | undefined,
  dayCalls: [] as { options: DayArgs[0]; queryOptions: DayArgs[1] }[],
  // What the day-pages hook hands the route to pass on to the photo list.
  loadDays: vi.fn<ReturnType<typeof useDateAlbumDayPages>>(),
  navigate: vi.fn<UseNavigateResult<string>>(),
  saveDefault: vi.fn<(request: SaveDefaultRequest, callbacks: SaveDefaultCallbacks) => void>(),
  listCalls: [] as { options: ListArgs[0]; queryOptions: ListArgs[1] }[],
  // One object, like the query cache: a fresh one per render loops the
  // route's effect that flattens it.
  listResult: {
    data: [] as unknown[] | undefined,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn<() => Promise<unknown>>(),
  },
  listProps: undefined as PhotoListViewProps | undefined,
  renders: [] as PhotoListViewProps[],
  noScanDirectory: false,
  userFailed: false,
  userRefetch: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options?: { component?: React.ComponentType }) => {
    stubs.component = options?.component;
    return {};
  },
  useNavigate: () => stubs.navigate,
  // As the router does: the filter hook reads its keys through `select`.
  useSearch: ({ select }: { select: (search: Record<string, unknown>) => unknown }) => select(stubs.search),
}));
vi.mock("../../api_client/user/hooks", () => ({
  useCurrentUserSelfDetailsQuery: () =>
    stubs.userFailed
      ? { data: undefined, isError: true, isFetching: false, refetch: stubs.userRefetch }
      : { data: stubs.user, isError: false, isFetching: false, refetch: stubs.userRefetch },
  useSaveDefaultTimelineFilterMutation: () => ({ mutate: stubs.saveDefault, isPending: false }),
}));
vi.mock("../../api_client/albums/hooks", () => ({
  useFetchDateAlbumsQuery: (...[options, queryOptions]: ListArgs) => {
    stubs.listCalls.push({ options, queryOptions });
    return stubs.listResult;
  },
  useDateAlbumDayPages: (...[options, queryOptions]: DayArgs) => {
    stubs.dayCalls.push({ options, queryOptions });
    return stubs.loadDays;
  },
}));
vi.mock("../../components/preparation/useTimelinePreparation", () => ({
  useTimelinePreparation: () => ({ preparing: undefined, firstScan: null, isChecking: false }),
}));
vi.mock("../../components/photolist/useWatchedEmptyText", () => ({ useWatchedEmptyText: () => undefined }));
vi.mock("../../components/photolist/useScanEmptyStateAction", () => ({
  useHasNoScanDirectory: () => stubs.noScanDirectory,
}));
// Pulls in the slideshow and its lightbox, which these tests never open.
vi.mock("../../components/memories/MemoriesStrip", () => ({ MemoriesStrip: () => null }));
vi.mock("../../components/photolist/PhotoListView", () => ({
  PhotoListView: (props: PhotoListViewProps) => {
    stubs.listProps = props;
    stubs.renders.push(props);
    return null;
  },
}));

beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
  // The cold import of the route takes seconds, longer when the suite runs in parallel
  await import("./index");
}, 30_000);

beforeEach(() => {
  stubs.search = {};
  stubs.user = { id: 1, default_timeline_filter: { hide_screenshots: true } };
  stubs.navigate.mockReset();
  stubs.saveDefault.mockReset();
  stubs.listCalls = [];
  stubs.dayCalls = [];
  stubs.listProps = undefined;
  stubs.noScanDirectory = false;
});

// What the route last rendered PhotoListView with.
function listProps() {
  if (!stubs.listProps) throw new Error("PhotoListView was not rendered");
  return stubs.listProps;
}

// The props of the Filter button the route puts in the header toolbar.
function popoverProps() {
  const button = listProps().headerActions;
  if (!React.isValidElement<React.ComponentProps<typeof TimelineFilterPopover>>(button)) {
    throw new Error("no filter button");
  }
  expect(button.type).toBe(TimelineFilterPopover);
  return button.props;
}

async function renderTimeline() {
  const Timeline = defined(stubs.component);
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(<Timeline />);
  });
  return defined(stubs.listCalls.at(-1));
}

describe("the main timeline filter", () => {
  it("applies the saved default to the queries and to select-all", async () => {
    const { options, queryOptions } = await renderTimeline();
    expect(queryOptions?.skip).toBe(false);
    expect(options.timelineFilter).toEqual({
      media: "all",
      hide_screenshots: true,
      hide_documents: false,
      favorites: false,
    });
    expect(listProps().photosetQuery).toEqual({ archived: false, hide_screenshots: true });
  });

  it("lets URL params override the default key by key", async () => {
    stubs.search = { hide_screenshots: false, hide_documents: true, media: "photos" };
    const { options } = await renderTimeline();
    expect(options.timelineFilter).toEqual({
      media: "photos",
      hide_screenshots: false,
      hide_documents: true,
      favorites: false,
    });
    // Select-all acts on exactly this view.
    expect(listProps().photosetQuery).toEqual({ archived: false, media: "photos", hide_documents: true });
  });

  it("waits for the saved default before fetching", async () => {
    stubs.user = undefined;
    const { queryOptions } = await renderTimeline();
    expect(queryOptions?.skip).toBe(true);
    expect(listProps().loading).toBe(true);
  });

  it("writes a changed filter to the URL as overrides of the default", async () => {
    await renderTimeline();
    const popover = popoverProps();
    await act(async () => {
      popover.onChange({ media: "videos", hide_screenshots: true, hide_documents: false, favorites: false });
    });
    expect(stubs.navigate).toHaveBeenCalledWith({ to: "/", search: { media: "videos" }, replace: true });

    await act(async () => {
      popover.onReset();
    });
    expect(stubs.navigate).toHaveBeenLastCalledWith({ to: "/", search: {}, replace: true });
  });

  it("saves the view as the default and then drops the URL overrides", async () => {
    stubs.search = { hide_documents: true };
    await renderTimeline();
    await act(async () => {
      popoverProps().onSaveDefault();
    });
    const [request, callbacks] = defined(stubs.saveDefault.mock.calls[0], "the save call");
    expect(request).toEqual({
      userId: 1,
      filter: { media: "all", hide_screenshots: true, hide_documents: true, favorites: false },
    });
    await act(async () => {
      callbacks.onSuccess();
    });
    expect(stubs.navigate).toHaveBeenLastCalledWith({ to: "/", search: {}, replace: true });
  });

  it("says what the filter hides under the counter", async () => {
    await renderTimeline();
    const summary = listProps().additionalSubHeader;
    expect(React.isValidElement<{ children?: React.ReactNode }>(summary) && summary.props.children).toBe(
      "Filtered: no screenshots"
    );

    stubs.user = { id: 1, default_timeline_filter: {} };
    await renderTimeline();
    expect(listProps().additionalSubHeader).toBeNull();
  });

  it("hands the popover its readiness", async () => {
    stubs.user = undefined;
    await renderTimeline();
    expect(popoverProps().ready).toBe(false);
  });

  it("tells an empty library from a filter that hides everything", async () => {
    stubs.user = { id: 1, photo_count: 0, default_timeline_filter: { hide_screenshots: true } };
    await renderTimeline();
    expect(listProps().emptyStateConfig?.actionLink).toBe("/library");

    stubs.user = { id: 1, photo_count: 12, default_timeline_filter: { hide_screenshots: true } };
    await renderTimeline();
    expect(listProps().emptyStateConfig?.title).toBe("Nothing matches this filter");
  });

  it("points a user without a scan folder at what others shared, unless a filter hides their photos", async () => {
    stubs.noScanDirectory = true;
    stubs.user = { id: 1, photo_count: 0, default_timeline_filter: {} };
    await renderTimeline();
    expect(listProps().emptyStateConfig?.actionLink).toBe("/sharing/withme/albums");

    stubs.user = { id: 1, photo_count: 12, default_timeline_filter: { hide_screenshots: true } };
    await renderTimeline();
    expect(listProps().emptyStateConfig?.title).toBe("Nothing matches this filter");
  });

  it("loads the days on screen under the filter the list is read with", async () => {
    const Timeline = defined(stubs.component);
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(<Timeline />);
    });
    expect(listProps().updateGroups).toBe(stubs.loadDays);
    expect(defined(stubs.dayCalls.at(-1)).options).toEqual(defined(stubs.listCalls.at(-1)).options);
    expect(defined(stubs.dayCalls.at(-1)).queryOptions?.skip).toBe(false);

    stubs.search = { media: "videos" };
    await act(async () => {
      root.render(<Timeline />);
    });
    expect(defined(stubs.dayCalls.at(-1)).options.timelineFilter).toMatchObject({ media: "videos" });
    expect(defined(stubs.dayCalls.at(-1)).options).toEqual(defined(stubs.listCalls.at(-1)).options);
  });
});

describe("a failed timeline request (#2221)", () => {
  it("hands PhotoListView an error with a Retry that refetches, not just the empty state", async () => {
    const failed = { ...stubs.listResult, data: undefined, isError: true };
    stubs.listResult = failed;
    try {
      await renderTimeline();
      const error = listProps().error;
      expect(error).toBeDefined();
      act(() => defined(error).onRetry());
      expect(failed.refetch).toHaveBeenCalledTimes(1);
    } finally {
      stubs.listResult = { ...failed, data: [], isError: false };
    }
  });

  it("does not spin forever when the user's details (the saved filter) failed to load", async () => {
    stubs.userFailed = true;
    try {
      await renderTimeline();
      expect(listProps().loading).toBe(false);
      act(() => defined(listProps().error).onRetry());
      expect(stubs.userRefetch).toHaveBeenCalledTimes(1);
    } finally {
      stubs.userFailed = false;
    }
  });

  it("passes no error while the photos are there", async () => {
    await renderTimeline();
    expect(listProps().error).toBeUndefined();
  });
});

describe("the timeline's flat photo list", () => {
  it("never hands the lightbox the last filter's photos with the new filter's groups", async () => {
    const photo = { id: "a1", image_hash: "a1", aspectRatio: 1, isTemp: false };
    const loaded = { ...stubs.listResult, data: [{ id: 1, date: "2026-01-01", location: "", items: [photo] }] };
    stubs.listResult = loaded;
    try {
      const Timeline = defined(stubs.component);
      const root = createRoot(document.createElement("div"));
      await act(async () => {
        root.render(<Timeline />);
      });
      // A new filter: its list is not in yet.
      stubs.listResult = { ...loaded, data: undefined, isLoading: true };
      stubs.renders = [];
      await act(async () => {
        root.render(<Timeline />);
      });
      expect(stubs.renders.length).toBeGreaterThan(0);
      stubs.renders.forEach(props => {
        expect(props.photoset).toEqual([]);
        expect(props.idx2hash).toEqual([]);
      });
      await act(async () => root.unmount());
    } finally {
      stubs.listResult = { ...loaded, data: [], isLoading: false };
    }
  });
});

describe("timeline memories strip preference", () => {
  it("shows the memories banner when enabled or omitted, and hides it when disabled", async () => {
    stubs.user = { id: 1, default_timeline_filter: {}, show_memories_in_timeline: true };
    await renderTimeline();
    expect(listProps().banner).toBeDefined();

    stubs.user = { id: 1, default_timeline_filter: {}, show_memories_in_timeline: false };
    await renderTimeline();
    expect(listProps().banner).toBeUndefined();

    stubs.user = { id: 1, default_timeline_filter: {} };
    await renderTimeline();
    expect(listProps().banner).toBeDefined();
  });

  it("waits for the profile before showing the memories strip", async () => {
    stubs.user = undefined;
    await renderTimeline();
    expect(listProps().banner).toBeUndefined();
  });
});
