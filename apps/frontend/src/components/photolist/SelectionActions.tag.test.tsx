import { PigPhoto } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { useMarkPhotosDeletedMutation } from "../../api_client/photos/hooks";
import type { RemoveFromTagParams } from "../../api_client/tags/types";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { SelectionActions } from "./SelectionActions";

type Props = React.ComponentProps<typeof SelectionActions>;
type MarkDeleted = ReturnType<typeof useMarkPhotosDeletedMutation>["mutate"];

const hooks = vi.hoisted(() => ({
  pathname: "/album/tags/7",
  removeFromTag: vi.fn<(params: RemoveFromTagParams) => void>(),
  deleted: vi.fn<MarkDeleted>(),
}));
vi.mock("./FileActionItems", () => ({ FileActionItems: () => null, SelectionFileItems: () => null }));
vi.mock("@tanstack/react-router", () => ({ useLocation: () => ({ pathname: hooks.pathname }) }));
vi.mock("../../api_client/tags/hooks", () => ({
  useRemoveFromTagMutation: () => ({ mutate: hooks.removeFromTag }),
}));
vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ userId: 1 }) }));
vi.mock("../../api_client/albums/hooks", () => ({
  useRemovePhotoFromUserAlbumMutation: () => ({ mutate: vi.fn<() => void>() }),
}));
vi.mock("../../api_client/photos/hooks", () => ({
  useMarkPhotosDeletedMutation: () => ({ mutate: hooks.deleted }),
  useSetFavoritePhotosMutation: () => ({ mutate: vi.fn<() => void>() }),
  useSetPhotosRatingMutation: () => ({ mutate: vi.fn<() => void>() }),
  useSetPhotosColorLabelMutation: () => ({ mutate: vi.fn<() => void>() }),
  useSetPhotosPickMutation: () => ({ mutate: vi.fn<() => void>() }),
  useSetPhotosHiddenMutation: () => ({ mutate: vi.fn<() => void>() }),
  useSetPhotosArchivedMutation: () => ({ mutate: vi.fn<() => void>() }),
  useSetPhotosPublicMutation: () => ({ mutate: vi.fn<() => void>() }),
  useSetPhotosCategoryMutation: () => ({ mutate: vi.fn<() => void>() }),
}));
vi.mock("../../api_client/jobs", () => ({ useDownloadPhotosMutation: () => ({ mutate: vi.fn<() => void>() }) }));
vi.mock("../../api_client/stacks", () => ({
  useCreateManualStackMutation: () => ({ mutate: vi.fn<() => void>() }),
  useMergeStacksMutation: () => ({ mutate: vi.fn<() => void>() }),
  useRemoveFromStackMutation: () => ({ mutateAsync: vi.fn<() => void>() }),
}));
vi.mock("../modals/ModalDownloadOptions", () => ({ ModalDownloadOptions: () => null }));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: undefined }),
}));
beforeAll(async () => {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  hooks.pathname = "/album/tags/7";
  hooks.removeFromTag.mockReset();
  hooks.deleted.mockReset();
});

const photo = PigPhoto.parse({ id: "00000000-0000-4000-8000-000000000001", image_hash: "h1", aspectRatio: 1 });
const left = PigPhoto.parse({ id: "00000000-0000-4000-8000-000000000002", image_hash: "h2", aspectRatio: 1 });

async function renderBar(props: Partial<Props> = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const onDone = vi.fn<Props["onDone"]>();
  await act(async () => {
    root.render(
      <MantineProvider>
        <SelectionActions
          albumID="7"
          title="Italy"
          selected={{ kind: "some", items: [photo] }}
          onDone={onDone}
          onSharePhotos={vi.fn<Props["onSharePhotos"]>()}
          onShareAlbum={vi.fn<Props["onShareAlbum"]>()}
          onAddToAlbum={vi.fn<Props["onAddToAlbum"]>()}
          onAddTags={vi.fn<Props["onAddTags"]>()}
          setAlbumCover={vi.fn<Props["setAlbumCover"]>()}
          {...props}
        />
      </MantineProvider>
    );
  });
  const button = (label: string) =>
    Array.from(container.querySelectorAll("button")).find(
      el => (el.getAttribute("aria-label") ?? el.textContent?.trim()) === label
    );
  return {
    button,
    onDone,
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

describe("the selection bar on a tag's page", () => {
  it("shows Remove from tag where Move to trash was", async () => {
    const bar = await renderBar();
    expect(bar.button(i18n.t("selectionactions.removefromtag"))).toBeDefined();
    expect(bar.button(i18n.t("selectionactions.deleted"))).toBeUndefined();
    expect(bar.button(i18n.t("selectionactions.addtags"))).toBeDefined();
    await bar.cleanup();
  });

  it("removes the picked photos from this tag and the tags inside it, then ends the selection", async () => {
    const bar = await renderBar();
    await act(async () => defined(bar.button(i18n.t("selectionactions.removefromtag"))).click());
    expect(hooks.removeFromTag).toHaveBeenCalledWith({
      id: 7,
      name: "Italy",
      photos: [photo.id],
      selectAll: undefined,
      count: 1,
    });
    expect(bar.onDone).toHaveBeenCalledTimes(1);
    expect(hooks.deleted).not.toHaveBeenCalled();
    await bar.cleanup();
  });

  it("sends Select all as the tag's query, less the photos left out", async () => {
    const bar = await renderBar({
      selected: { kind: "all", query: { tag: 7 }, excluded: [left], leftOut: 1, total: 5 },
    });
    await act(async () => defined(bar.button(i18n.t("selectionactions.removefromtag"))).click());
    expect(hooks.removeFromTag).toHaveBeenCalledWith({
      id: 7,
      name: "Italy",
      photos: [],
      selectAll: { query: { tag: 7 }, excludedHashes: ["h2"] },
      count: 4,
    });
    await bar.cleanup();
  });
});

describe("the selection bar elsewhere", () => {
  it("keeps Move to trash and has no Remove from tag, but offers Add tags", async () => {
    hooks.pathname = "/album/user/867";
    const bar = await renderBar({ albumID: "867", title: "Trip" });
    expect(bar.button(i18n.t("selectionactions.removefromtag"))).toBeUndefined();
    expect(bar.button(i18n.t("selectionactions.deleted"))).toBeDefined();
    expect(bar.button(i18n.t("selectionactions.addtags"))).toBeDefined();
    await bar.cleanup();
  });

  it("opens the tag dialog from Add tags", async () => {
    hooks.pathname = "/";
    const onAddTags = vi.fn<Props["onAddTags"]>();
    const bar = await renderBar({ albumID: undefined, onAddTags });
    await act(async () => defined(bar.button(i18n.t("selectionactions.addtags"))).click());
    expect(onAddTags).toHaveBeenCalledTimes(1);
    await bar.cleanup();
  });
});
