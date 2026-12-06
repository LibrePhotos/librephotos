import { ApiError, duplicateKeys } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";

const stubs = vi.hoisted(() => ({
  post: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
}));

vi.mock("../api", () => ({ apiClient: { post: stubs.post } }));

const { useResolveDuplicateMutation } = await import("./hooks");

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.clearAllMocks();
});

async function renderResolve(client: QueryClient) {
  const result: { current?: ReturnType<typeof useResolveDuplicateMutation> } = {};
  function Probe() {
    result.current = useResolveDuplicateMutation();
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
  return { result, unmount: () => act(async () => root.unmount()) };
}

describe("useResolveDuplicateMutation", () => {
  it("refreshes the group after the server refuses the photo to keep", async () => {
    stubs.post.mockRejectedValue(
      new ApiError(409, "/duplicates/d1/resolve", "Conflict", {
        errors: [{ field: null, message: "The photo to keep is in the trash.", code: "kept_photo_in_trash" }],
      })
    );
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result, unmount } = await renderResolve(client);

    await act(async () => {
      await defined(result.current)
        .mutateAsync({ id: "d1", keep_photo_id: "p1", trash_others: true })
        .catch(() => undefined);
    });

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([duplicateKeys.detail("d1")]);
    await unmount();
  });
});
