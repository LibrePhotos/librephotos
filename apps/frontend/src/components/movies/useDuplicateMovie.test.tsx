import { ApiClientProvider, createApiClient } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import "../../i18n";
import { useDuplicateMovie } from "./useDuplicateMovie";

const requests: { method: string; url: string; body: string }[] = [];
const COPY = {
  id: "4f1c2d3e-0000-4000-8000-000000000009",
  title: "Sea day copy",
  aspect: "16:9",
  document: { clips: [], titles: [], music: null },
  version: 1,
};

const API = createApiClient({
  baseUrl: "",
  tokens: { getAccessToken: () => null, getRefreshToken: () => null, setAccessToken: () => {}, clearTokens: () => {} },
  fetch: async (input, init) => {
    requests.push({ method: init?.method ?? "GET", url: String(input), body: String(init?.body ?? "") });
    return new Response(JSON.stringify(COPY), { status: 201, headers: { "content-type": "application/json" } });
  },
});

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

describe("useDuplicateMovie", () => {
  it("copies a movie in one request, music and all, under a name in the app's language", async () => {
    const result: { current?: ReturnType<typeof useDuplicateMovie> } = {};
    function Probe() {
      result.current = useDuplicateMovie();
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

    await act(async () => result.current?.({ id: "m1", title: "Sea day" }));

    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.url).toMatch(/\/movies\/m1\/duplicate\/$/);
    expect(JSON.parse(requests[0]?.body ?? "{}")).toEqual({ title: "Sea day copy" });
    await act(async () => root.unmount());
  });
});
