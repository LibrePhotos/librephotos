import { photoGridKeys } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { defined } from "../../../util/defined.test-utils";
import { ApiError } from "../../apiError";
import { usePurgeDeletedPhotosMutation, type TrashNow } from "./usePurgeDeletedPhotosMutation";

const mocks = vi.hoisted(() => ({
  delete: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
  invalidateQueries: vi.fn<(filters: { queryKey: readonly unknown[] }) => Promise<void>>(),
  saveFailed: vi.fn<(message: string | null) => void>(),
}));

vi.mock("../../api", () => ({
  apiClient: { delete: mocks.delete },
  queryClient: { invalidateQueries: mocks.invalidateQueries },
}));
vi.mock("../../../service/notifications", () => ({ notification: { saveFailed: mocks.saveFailed } }));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

describe("usePurgeDeletedPhotosMutation", () => {
  it("refreshes the trash count when the server says the trash changed", async () => {
    mocks.delete.mockRejectedValue(
      new ApiError("Conflict", 409, "The trash changed", "/photosedit/delete/", {
        errors: [
          {
            code: "selection_changed",
            count: "4",
            snapshot_at: "2026-12-01T10:00:00Z",
            snapshot_digest: "d1",
          },
        ],
      })
    );
    mocks.invalidateQueries.mockResolvedValue(undefined);
    const told: TrashNow[] = [];
    let mutation: ReturnType<typeof usePurgeDeletedPhotosMutation> | undefined;
    function Probe() {
      mutation = usePurgeDeletedPhotosMutation({ onSelectionChanged: now => told.push(now) });
      return null;
    }
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Probe />
        </QueryClientProvider>
      );
    });

    await act(async () => {
      await defined(mutation)
        .mutateAsync({ selection: { image_hashes: ["a", "b"] } })
        .catch(() => undefined);
    });

    expect(told).toEqual([{ count: 4, snapshot: { at: "2026-12-01T10:00:00Z", digest: "d1" } }]);
    expect(mocks.invalidateQueries.mock.calls.map(([filters]) => filters.queryKey)).toContainEqual(
      photoGridKeys.trashCount()
    );
    expect(mocks.saveFailed).not.toHaveBeenCalled();
    await act(async () => {
      root.unmount();
    });
  });
});
