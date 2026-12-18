import { ApiClientProvider, createApiClient, photoBookKeys, type PhotoBook } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { emptyDocument } from "../document/pages";
import { freshBook, useOpenedBook } from "./useOpenedBook";

const BOOK_ID = "4f1c2d3e-0000-4000-8000-0000000000b1";
const API = createApiClient({
  baseUrl: "",
  tokens: { getAccessToken: () => null, getRefreshToken: () => null, setAccessToken: () => {}, clearTokens: () => {} },
});

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function bookAt(version: number): PhotoBook {
  const document = emptyDocument("square-21");
  return {
    id: BOOK_ID,
    title: "Sea",
    size: "square-21",
    page_count: 1,
    photo_count: 0,
    cover: document.pages[0] ?? { id: "p1", background: "#ffffff", items: [] },
    photos: {},
    version,
    updated_at: "2026-12-18T00:00:00Z",
    document,
  };
}

function answer(book: PhotoBook) {
  return new Response(JSON.stringify(book), { status: 200, headers: { "Content-Type": "application/json" } });
}

async function openWith(client: QueryClient) {
  const seen: { first: PhotoBook | null | undefined; last: PhotoBook | null } = { first: undefined, last: null };
  function Probe() {
    const { initial } = useOpenedBook(BOOK_ID);
    if (seen.first === undefined) seen.first = initial;
    seen.last = initial;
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
  return { seen, unmount: () => act(async () => root.unmount()) };
}

describe("useOpenedBook", () => {
  it("opens a book that was just created from the cache, on the first render", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(bookAt(2)))
    );
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: false } } });
    client.setQueryData(photoBookKeys.detail(BOOK_ID), bookAt(1));
    client.setQueryData(photoBookKeys.list(), []);
    const { seen, unmount } = await openWith(client);
    expect(seen.first?.version).toBe(1);
    expect(seen.last?.version).toBe(1);
    await unmount();
    expect(client.getQueryData(photoBookKeys.detail(BOOK_ID))).toBeUndefined();
    expect(client.getQueryState(photoBookKeys.list())?.isInvalidated).toBe(true);
  });

  it("fetches the stored book when the cached copy is old", async () => {
    const fetchStub = vi.fn(async () => answer(bookAt(3)));
    vi.stubGlobal("fetch", fetchStub);
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: false } } });
    client.setQueryData(photoBookKeys.detail(BOOK_ID), bookAt(1), { updatedAt: Date.now() - 60_000 });
    const { seen, unmount } = await openWith(client);
    expect(seen.first).toBeNull();
    expect(seen.last?.version).toBe(3);
    expect(fetchStub).toHaveBeenCalled();
    await unmount();
  });

  it("counts a copy as fresh only for a short while", () => {
    expect(freshBook(bookAt(1), 1000, 2000)?.version).toBe(1);
    expect(freshBook(bookAt(1), 1000, 60_000)).toBeNull();
    expect(freshBook(undefined, 1000, 2000)).toBeNull();
  });
});
