import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { useTrashCounts } from "./EmptyTrashButton";

const mocks = vi.hoisted(() => ({
  dateAlbums: vi.fn<(options: { mediaType?: string }) => { data: { numberOfItems: number }[] }>(),
  trashCount: vi.fn<() => { data: number | undefined; isError: boolean }>(),
}));

vi.mock("../../api_client/albums/hooks", () => ({ useFetchDateAlbumsQuery: mocks.dateAlbums }));
vi.mock("../../api_client/photos/hooks", () => ({
  useTrashCountQuery: mocks.trashCount,
  useEmptyTrashMutation: () => ({ mutate: () => undefined, isPending: false }),
  useFollowEmptyTrashJob: () => null,
}));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  mocks.dateAlbums.mockReset();
  mocks.trashCount.mockReset();
  mocks.dateAlbums.mockImplementation(options => ({
    data: [{ numberOfItems: options.mediaType === "videos" ? 0 : 1 }],
  }));
  mocks.trashCount.mockReturnValue({ data: 2, isError: false });
});

async function renderCounts() {
  let counts: ReturnType<typeof useTrashCounts> | undefined;
  function Probe() {
    counts = useTrashCounts();
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(<Probe />);
  });
  await act(async () => root.unmount());
  return defined(counts);
}

describe("useTrashCounts", () => {
  it("takes the total emptying deletes over the listed photos", async () => {
    const counts = await renderCounts();

    expect(counts.total).toBe(2);
    expect(counts.listedTotal).toBe(1);
  });

  it("falls back to the listed photos on a server without the count", async () => {
    mocks.trashCount.mockReturnValue({ data: undefined, isError: true });

    const counts = await renderCounts();

    expect(counts.total).toBe(1);
  });
});
