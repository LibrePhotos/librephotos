import { ApiClientProvider, createApiClient, movieKeys, type Movie } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { useOpenedMovie } from "./useOpenedMovie";

const MOVIE_ID = "4f1c2d3e-0000-4000-8000-0000000000a1";
const API = createApiClient({
  baseUrl: "",
  tokens: { getAccessToken: () => null, getRefreshToken: () => null, setAccessToken: () => {}, clearTokens: () => {} },
});

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

function movieAt(version: number): Movie {
  return {
    id: MOVIE_ID,
    title: "Sea",
    aspect: "16:9",
    duration: 0,
    clip_count: 0,
    covers: [],
    version,
    updated_at: "2026-12-17T00:00:00Z",
    export: { state: "none", progress: 0, photo_id: null, image_hash: null, error: null, job_id: null, version: null },
    document: { version: 1, aspect: "16:9", clips: [], titles: [], music: null },
    media: {},
    music_file: null,
  };
}

describe("useOpenedMovie", () => {
  it("opens a movie that was just created and is fresh in the cache", async () => {
    const fetchStub = vi.fn(
      async () =>
        new Response(JSON.stringify(movieAt(2)), { status: 200, headers: { "Content-Type": "application/json" } })
    );
    vi.stubGlobal("fetch", fetchStub);
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: false } } });
    client.setQueryData(movieKeys.detail(MOVIE_ID), movieAt(1));
    const seen: { initial: Movie | null } = { initial: null };
    function Probe() {
      seen.initial = useOpenedMovie(MOVIE_ID).initial;
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(
        <ApiClientProvider client={API}>
          <QueryClientProvider client={client}>
            <Probe />
          </QueryClientProvider>
        </ApiClientProvider>
      );
    });
    await act(async () => new Promise(resolve => setTimeout(resolve, 20)));
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(seen.initial?.version).toBe(2);
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });
});
