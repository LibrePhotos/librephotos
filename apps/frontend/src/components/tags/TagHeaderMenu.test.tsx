import type { DeleteTagParams } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import type { UseNavigateResult } from "@tanstack/react-router";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MergeTagsParams } from "../../api_client/tags/types";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import type { TagDeleteModal } from "../album/TagDeleteModal";
import { TagHeaderMenu } from "./TagHeaderMenu";
import type { TagTargetModal } from "./TagTargetModal";
import type { TagNode } from "./tagTree";

type TargetProps = React.ComponentProps<typeof TagTargetModal>;
type DeleteProps = React.ComponentProps<typeof TagDeleteModal>;
type Done = { onSuccess?: () => void };

const stubs = vi.hoisted(() => ({
  navigate: vi.fn<UseNavigateResult<string>>(),
  move: vi.fn<(params: { id: number; parent: number | null }) => void>(),
  merge: vi.fn<(params: MergeTagsParams, done: Done) => void>(),
  remove: vi.fn<(params: DeleteTagParams, done: Done) => void>(),
  targets: {} as Record<string, TargetProps>,
  deleteDialog: undefined as DeleteProps | undefined,
}));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => stubs.navigate }));
vi.mock("../../api_client/tags/hooks", () => ({
  useMoveTagMutation: () => ({ mutate: stubs.move }),
  useMergeTagsMutation: () => ({ mutate: stubs.merge }),
  useDeleteTagMutation: () => ({ mutate: stubs.remove }),
}));
vi.mock("./TagTargetModal", () => ({
  TagTargetModal: (props: TargetProps) => {
    stubs.targets[props.mode] = props;
    return null;
  },
}));
vi.mock("../album/TagDeleteModal", () => ({
  TagDeleteModal: (props: DeleteProps) => {
    stubs.deleteDialog = props;
    return null;
  },
}));

const travel: TagNode = { id: 1, name: "Travel", parent: null };
const italy: TagNode = { id: 2, name: "Italy", parent: 1 };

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

let root: Root | undefined;
const onRename = vi.fn<() => void>();

async function render(tag: TagNode = italy) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    defined(root).render(
      <MantineProvider env="test">
        <TagHeaderMenu tag={tag} tags={[travel, italy]} onRename={onRename} />
      </MantineProvider>
    )
  );
}

beforeEach(() => {
  stubs.navigate.mockReset();
  stubs.move.mockReset();
  stubs.merge.mockReset().mockImplementation((_, { onSuccess }) => onSuccess?.());
  stubs.remove.mockReset().mockImplementation((_, { onSuccess }) => onSuccess?.());
  stubs.targets = {};
  stubs.deleteDialog = undefined;
  onRename.mockReset();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
});

const button = (name: string) =>
  defined(
    Array.from(document.body.querySelectorAll("button")).find(
      el => el.getAttribute("aria-label") === name || el.textContent?.trim() === name
    ),
    `button ${name}`
  );

async function pick(item: string) {
  await act(async () => button(i18n.t("tagalbum.actions")).click());
  await act(async () => button(item).click());
}

describe("TagHeaderMenu", () => {
  it("offers Rename, Move to…, Merge into… and Delete tag", async () => {
    await render();
    await act(async () => button(i18n.t("tagalbum.actions")).click());
    const items = Array.from(document.body.querySelectorAll('[role="menuitem"]')).map(el => el.textContent?.trim());
    expect(items).toEqual(["Rename", "Move to…", "Merge into…", "Delete tag"]);
  });

  it("starts the rename in the title", async () => {
    await render();
    await pick("Rename");
    expect(onRename).toHaveBeenCalledTimes(1);
  });

  it("moves the tag where the dialog says", async () => {
    await render();
    await pick("Move to…");
    const move = defined(stubs.targets.move);
    expect(move.opened).toBe(true);
    await act(async () => move.onSubmit(null));
    expect(stubs.move).toHaveBeenCalledWith({ id: 2, name: "Italy", parent: null, parentName: null });
  });

  it("merges into the picked tag and opens it", async () => {
    await render();
    await act(async () => defined(stubs.targets.merge).onSubmit(travel));
    expect(stubs.merge).toHaveBeenCalledWith(
      { id: 1, name: "Travel", sourceId: 2, sourceName: "Italy" },
      expect.anything()
    );
    expect(stubs.navigate).toHaveBeenCalledWith({ to: "/album/tags/$id", params: { id: "1" } });
  });

  it("goes to the parent after Delete, or to the list for a top-level tag", async () => {
    await render();
    await act(async () => defined(stubs.deleteDialog).onConfirm());
    expect(stubs.remove).toHaveBeenCalledWith({ id: 2, name: "Italy" }, expect.anything());
    expect(stubs.navigate).toHaveBeenLastCalledWith({ to: "/album/tags/$id", params: { id: "1" } });

    await act(async () => root?.unmount());
    await render(travel);
    await act(async () => defined(stubs.deleteDialog).onConfirm());
    expect(stubs.navigate).toHaveBeenLastCalledWith({ to: "/album/tags" });
  });

  it("names the tag in the Delete dialog and says when it has tags inside", async () => {
    await render(travel);
    expect(defined(stubs.deleteDialog)).toMatchObject({ name: "Travel", hasInside: true });

    await act(async () => root?.unmount());
    await render(italy);
    expect(defined(stubs.deleteDialog)).toMatchObject({ name: "Italy", hasInside: false });
  });
});
