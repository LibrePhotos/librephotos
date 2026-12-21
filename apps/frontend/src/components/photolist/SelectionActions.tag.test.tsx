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
  removeFromAlbum: vi.fn<(params: { id: string; title: string; photos: string[] }) => void>(),
  deleted: vi.fn<MarkDeleted>(),
  tags: [{ id: 7, name: "Italy", parent: null }] as Array<{ id: number; name: string; parent: number | null }>,
}));
vi.mock("./FileActionItems", () => ({ FileActionItems: () => null, SelectionFileItems: () => null }));
vi.mock("@tanstack/react-router", () => ({ useLocation: () => ({ pathname: hooks.pathname }) }));
vi.mock("../../api_client/tags/hooks", () => ({
  useRemoveFromTagMutation: () => ({ mutate: hooks.removeFromTag }),
  useFetchTagsQuery: () => ({ data: hooks.tags }),
}));
vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ userId: 1 }) }));
vi.mock("../../api_client/albums/hooks", () => ({
  useRemovePhotoFromUserAlbumMutation: () => ({ mutate: hooks.removeFromAlbum }),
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
  hooks.removeFromAlbum.mockReset();
  hooks.tags = [{ id: 7, name: "Italy", parent: null }];
  hooks.deleted.mockReset();
});

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 250));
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
    container,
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
      hasInside: false,
    });
    expect(bar.onDone).toHaveBeenCalledTimes(1);
    expect(hooks.deleted).not.toHaveBeenCalled();
    await bar.cleanup();
  });

  it("asks before Select all is removed, naming the count, the tag and its tags inside", async () => {
    hooks.tags = [
      { id: 7, name: "Italy", parent: null },
      { id: 8, name: "Rome", parent: 7 },
    ];
    const bar = await renderBar({
      selected: { kind: "all", query: { tag: 7 }, excluded: [left], leftOut: 1, total: 5 },
    });
    await act(async () => defined(bar.button(i18n.t("selectionactions.removefromtag"))).click());
    await settle();
    expect(hooks.removeFromTag).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(i18n.t("tagalbum.removecountquestion", { count: 4, name: "Italy" }));
    expect(document.body.textContent).not.toContain(i18n.t("tagalbum.removeallquestion", { count: 4, name: "Italy" }));
    expect(document.body.textContent).toContain(i18n.t("tagalbum.removeallinside"));

    const confirm = Array.from(document.querySelectorAll<HTMLButtonElement>(".mantine-Modal-root button")).find(
      button => button.textContent === i18n.t("selectionactions.removefromtag")
    );
    await act(async () => defined(confirm).click());
    expect(hooks.removeFromTag).toHaveBeenCalledWith({
      id: 7,
      name: "Italy",
      photos: [],
      selectAll: { query: { tag: 7 }, excludedHashes: ["h2"] },
      count: 4,
      hasInside: true,
    });
    await bar.cleanup();
  });

  it("has Remove from tag as a named icon in the phone bar and first in the ⋮ sheet", async () => {
    const bar = await renderBar();
    const icons = Array.from(bar.container.querySelectorAll<HTMLButtonElement>(".mantine-ActionIcon-root"));
    const icon = defined(
      icons.find(button => button.getAttribute("aria-label") === i18n.t("selectionactions.removefromtag"))
    );
    expect(icon.className).toContain("mantine-hidden-from-sm");

    await act(async () => defined(bar.button(i18n.t("selectionactions.photoactions"))).click());
    await settle();
    const items = Array.from(document.querySelectorAll<HTMLElement>("[role=menuitem]"));
    expect(items[0]?.textContent).toBe(i18n.t("selectionactions.removefromtag"));
    await act(async () => defined(items[0]).click());
    expect(hooks.removeFromTag).toHaveBeenCalledTimes(1);
    await bar.cleanup();
  });
});

describe("the selection bar elsewhere", () => {
  it("keeps Move to trash on the timeline and has no Remove from tag, but offers Add tags", async () => {
    hooks.pathname = "/";
    const bar = await renderBar({ albumID: undefined });
    expect(bar.button(i18n.t("selectionactions.removefromtag"))).toBeUndefined();
    expect(bar.button(i18n.t("selectionactions.deleted"))).toBeDefined();
    expect(bar.button(i18n.t("selectionactions.addtags"))).toBeDefined();
    await bar.cleanup();
  });

  it("shows Remove from album where the trash was on a user album, with the menu item's rules", async () => {
    hooks.pathname = "/album/user/867";
    const bar = await renderBar({ albumID: "867", title: "Trip" });
    expect(bar.button(i18n.t("selectionactions.deleted"))).toBeUndefined();
    await act(async () => defined(bar.button(i18n.t("selectionactions.removefromalbum"))).click());
    expect(hooks.removeFromAlbum).toHaveBeenCalledWith({
      id: "867",
      title: "Trip",
      photos: ["h1"],
      photoIds: ["00000000-0000-4000-8000-000000000001"],
    });
    expect(bar.onDone).toHaveBeenCalledTimes(1);
    await bar.cleanup();

    const locked = await renderBar({ albumID: "867", title: "Trip", albumLocked: true });
    await act(async () => defined(locked.button(i18n.t("selectionactions.removefromalbum"))).click());
    expect(hooks.removeFromAlbum).toHaveBeenCalledTimes(1);
    await locked.cleanup();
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
