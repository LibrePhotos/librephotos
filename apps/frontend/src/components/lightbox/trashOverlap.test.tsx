import type { Photo } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider, useMutation } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { makePhoto } from "./photoFixture.test-utils";
import { usePhotoActions } from "./usePhotoActions";

const calls = vi.hoisted(() => [] as { hash: string; resolve: () => void }[]);
const refreshed = vi.hoisted(() => [] as string[]);

vi.mock("../../api_client/photos/hooks", () => {
  const idle = () => ({ mutate: () => undefined, mutateAsync: async () => undefined, isPending: false });
  return {
    useFetchPhotoSharesQuery: () => ({ data: [] }),
    useSetFavoritePhotosMutation: idle,
    useSetPhotosArchivedMutation: idle,
    useSetPhotosHiddenMutation: idle,
    useSetPhotosRatingMutation: idle,
    useSetPhotosColorLabelMutation: idle,
    useSetPhotosPickMutation: idle,
    useMarkPhotosDeletedMutation: () =>
      useMutation({
        mutationFn: ({ image_hashes }: { image_hashes: string[] }) =>
          new Promise<void>(resolve => {
            calls.push({ hash: image_hashes[0] ?? "", resolve });
          }),
        onSuccess: (_data: void, { image_hashes }: { image_hashes: string[] }) => {
          refreshed.push(image_hashes[0] ?? "");
        },
      }),
  };
});

vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: undefined }),
}));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});
const unmounts: (() => void)[] = [];
afterEach(() => {
  while (unmounts.length) defined(unmounts.pop())();
  calls.length = 0;
  refreshed.length = 0;
});

const photo = (hash: string): Photo => makePhoto({ id: hash, image_hash: hash });

it("runs the lightbox's step for every trashed photo when a second trash went out before the first answered", async () => {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const afterTrash: string[] = [];
  let shown = "A";
  let latest: ReturnType<typeof usePhotoActions> | undefined;
  function Host() {
    const hash = shown;
    latest = usePhotoActions({
      photoDetail: photo(hash),
      isPublic: false,
      onAfterTrashToggle: () => afterTrash.push(hash),
    });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  const render = () =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Host />
        </QueryClientProvider>
      )
    );
  await render();
  unmounts.push(() => act(() => root.unmount()));

  await act(async () => defined(latest).toggleTrash());
  shown = "B";
  await render();
  await act(async () => defined(latest).toggleTrash());
  expect(calls.map(call => call.hash)).toEqual(["A", "B"]);

  await act(async () => defined(calls[0]).resolve());
  await act(async () => defined(calls[1]).resolve());

  expect(afterTrash).toEqual(["A", "B"]);
});

it("does not step the viewer for a trash that answers after it closed, and still refreshes the lists", async () => {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const afterTrash: string[] = [];
  let latest: ReturnType<typeof usePhotoActions> | undefined;
  function Host() {
    latest = usePhotoActions({
      photoDetail: photo("A"),
      isPublic: false,
      onAfterTrashToggle: () => afterTrash.push("A"),
    });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Host />
      </QueryClientProvider>
    )
  );
  await act(async () => defined(latest).toggleTrash());
  await act(async () => root.unmount());

  await act(async () => defined(calls[0]).resolve());

  expect(afterTrash).toEqual([]);
  expect(refreshed).toEqual(["A"]);
});
