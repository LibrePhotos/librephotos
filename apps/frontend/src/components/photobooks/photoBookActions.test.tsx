import { ApiClientProvider, createApiClient, useDeletePhotoBookMutation } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import "../../i18n";
import { useRenamePhotoBookMutation } from "./photoBookMutations";
import { useDuplicatePhotoBook } from "./useDuplicatePhotoBook";

const BOOK_ID = "4f1c2d3e-0000-4000-8000-0000000000b1";
const COVER = { id: "p1", background: "#ffffff", items: [] };
const BOOK = {
  id: BOOK_ID,
  title: "Sea day",
  size: "square-21",
  page_count: 1,
  photo_count: 0,
  cover: COVER,
  photos: {},
  version: 4,
  updated_at: "2026-12-18T10:00:00Z",
  document: { version: 1, size: "square-21", margin: 12, gap: 4, pages: [COVER] },
};

const requests: { method: string; url: string; body: string }[] = [];
const API = createApiClient({
  baseUrl: "",
  tokens: { getAccessToken: () => null, getRefreshToken: () => null, setAccessToken: () => {}, clearTokens: () => {} },
  fetch: async (input, init) => {
    const method = init?.method ?? "GET";
    requests.push({ method, url: String(input), body: String(init?.body ?? "") });
    if (method === "DELETE") return new Response(null, { status: 204 });
    const sent: unknown = init?.body ? JSON.parse(String(init.body)) : {};
    const title = typeof sent === "object" && sent !== null && "title" in sent ? sent.title : BOOK.title;
    return new Response(JSON.stringify({ ...BOOK, title }), {
      status: method === "POST" ? 201 : 200,
      headers: { "content-type": "application/json" },
    });
  },
});

async function withHook<T>(
  hook: () => T
): Promise<{ result: { current: T | undefined }; unmount: () => Promise<void> }> {
  const result: { current: T | undefined } = { current: undefined };
  function Probe() {
    result.current = hook();
    return null;
  }
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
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
  return { result, unmount: async () => act(async () => root.unmount()) };
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  requests.length = 0;
});

describe("photo book actions", () => {
  it("renames by saving the stored document under the version it was read at", async () => {
    const probe = await withHook(useRenamePhotoBookMutation);
    await act(async () => {
      await probe.result.current?.mutateAsync({ bookId: BOOK_ID, title: "Summer" });
    });
    expect(requests.map(request => request.method)).toEqual(["GET", "PUT"]);
    expect(JSON.parse(requests[1]?.body ?? "{}")).toEqual({
      title: "Summer",
      document: BOOK.document,
      base_version: 4,
    });
    await probe.unmount();
  });

  it("duplicates in one request under a name in the app's language", async () => {
    const probe = await withHook(useDuplicatePhotoBook);
    await act(async () => probe.result.current?.({ id: BOOK_ID, title: "Sea day" }));
    await act(async () => new Promise(resolve => setTimeout(resolve, 0)));
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toMatch(new RegExp(`/photo-books/${BOOK_ID}/duplicate/$`));
    expect(JSON.parse(requests[0]?.body ?? "{}")).toEqual({ title: "Sea day copy" });
    await probe.unmount();
  });

  it("deletes with one request", async () => {
    const probe = await withHook(useDeletePhotoBookMutation);
    await act(async () => {
      await probe.result.current?.mutateAsync(BOOK_ID);
    });
    expect(requests.map(request => request.method)).toEqual(["DELETE"]);
    expect(requests[0]?.url).toMatch(new RegExp(`/photo-books/${BOOK_ID}/$`));
    await probe.unmount();
  });
});
