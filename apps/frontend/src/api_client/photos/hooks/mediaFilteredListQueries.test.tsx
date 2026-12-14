/**
 * Recently added takes the page's media filter (#2216): each filter is its own cache entry, and the
 * request carries the filter's flag. No timestamp, No location and Not in an album list everything.
 */
import { photoGridKeys } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";

const stubs = vi.hoisted(() => ({
  get: vi.fn<(endpoint: string) => Promise<unknown>>(endpoint =>
    Promise.resolve(
      endpoint.startsWith("/photos/recentlyadded/")
        ? { date: null, results: [] }
        : { count: 0, next: null, previous: null, results: [] }
    )
  ),
}));

vi.mock("../../api", () => ({ apiClient: { get: stubs.get } }));

const { useFetchRecentlyAddedPhotosQuery } = await import("./useFetchRecentlyAddedPhotosQuery");
const { useFetchPhotosWithoutTimestampPages } = await import("./useFetchPhotosWithoutTimestampPages");
const { useFetchPhotosWithoutLocationPages } = await import("./useFetchPhotosWithoutLocationPages");
const { useFetchPhotosNotInAlbumPages } = await import("./useFetchPhotosNotInAlbumPages");

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

async function renderHook(hook: () => unknown) {
  const client = new QueryClient();
  function Probe() {
    hook();
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>
    );
  });
  await act(async () => root.unmount());
  return client;
}

describe("the media-filtered photo lists", () => {
  it("keys Recently added by the media filter and asks for it", async () => {
    const client = await renderHook(() => useFetchRecentlyAddedPhotosQuery("videos"));

    expect(client.getQueryData(photoGridKeys.recentlyAddedView("videos"))).toEqual({ date: null, results: [] });
    expect(client.getQueryData(photoGridKeys.recentlyAddedView("all"))).toBeUndefined();
    expect(stubs.get).toHaveBeenLastCalledWith("/photos/recentlyadded/?video=true");
  });

  it("asks Recently added for everything by default", async () => {
    const client = await renderHook(() => useFetchRecentlyAddedPhotosQuery());

    expect(client.getQueryData(photoGridKeys.recentlyAddedView("all"))).toBeDefined();
    expect(stubs.get).toHaveBeenLastCalledWith("/photos/recentlyadded/");
  });

  it.each([
    [() => useFetchPhotosWithoutTimestampPages([3]), "/photos/notimestamp/?page=3"],
    [() => useFetchPhotosWithoutLocationPages([2]), "/photos/nolocation/?page=2"],
    [() => useFetchPhotosNotInAlbumPages([1]), "/photos/no-album/?page=1"],
  ])("asks the lists without a media filter for everything", async (hook, request) => {
    await renderHook(hook);

    expect(stubs.get).toHaveBeenLastCalledWith(request);
  });
});
