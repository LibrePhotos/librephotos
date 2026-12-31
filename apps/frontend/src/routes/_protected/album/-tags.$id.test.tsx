import type { CreateTagParams } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoListView } from "../../../components/photolist/PhotoListView";
import type { TagHeaderMenu } from "../../../components/tags/TagHeaderMenu";
import i18n from "../../../i18n";
import { defined } from "../../../util/defined.test-utils";

type PhotoListProps = React.ComponentProps<typeof PhotoListView>;
type MenuProps = React.ComponentProps<typeof TagHeaderMenu>;

const rome = {
  id: 8,
  name: "Rome",
  photo_count: 3,
  total_photo_count: 5,
  parent: 7,
  child_count: 2,
  cover_photos: [],
};

const stubs = vi.hoisted(() => ({
  tagAlbum: undefined as unknown,
  isError: false,
  component: undefined as React.ComponentType | undefined,
  list: undefined as PhotoListProps | undefined,
  menu: undefined as MenuProps | undefined,
  create: vi.fn<(params: CreateTagParams, done: { onSuccess?: () => void }) => void>(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => {
    const route = (options?: { component?: React.ComponentType }) => {
      stubs.component = options?.component;
      return route;
    };
    route.useParams = () => ({ id: "7" });
    route.useSearch = () => ({});
    return route;
  },
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/album/tags/7" }),
  Link: ({ children, to, params }: { children?: React.ReactNode; to: string; params?: { id: string } }) => (
    <a href={params ? to.replace("$id", params.id) : to}>{children}</a>
  ),
}));
vi.mock("../../../api_client/tags/hooks", () => ({
  useFetchTagAlbumQuery: () => ({ data: stubs.tagAlbum, isLoading: false, isError: stubs.isError }),
  useFetchTagsQuery: () => ({ data: [{ id: 7, name: "Italy" }, rome] }),
  useRenameTagMutation: () => ({ mutate: () => {}, isPending: false }),
  useCreateTagMutation: () => ({ mutate: stubs.create, isPending: false }),
}));
vi.mock("../../../components/smartTags/FindMoreButton", () => ({ FindMoreButton: () => null }));
vi.mock("../../../components/tags/TagHeaderMenu", () => ({
  TagHeaderMenu: (props: MenuProps) => {
    stubs.menu = props;
    return null;
  },
}));
vi.mock("../../../components/photolist/PhotoListView", () => ({
  PhotoListView: (props: PhotoListProps) => {
    stubs.list = props;
    const { emptyStateConfig, photoset, collection, banner, headerMenu } = props;
    return (
      <div>
        <header data-testid="path">{collection?.path}</header>
        <h1>{collection?.title}</h1>
        {headerMenu}
        <section data-testid="banner">{banner}</section>
        {photoset.length === 0 && emptyStateConfig ? (
          <div data-testid="empty">
            <h2>{emptyStateConfig.title}</h2>
            <p>{emptyStateConfig.description}</p>
            <a href={emptyStateConfig.actionLink}>{emptyStateConfig.actionLabel}</a>
          </div>
        ) : null}
      </div>
    );
  },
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
  stubs.isError = false;
  stubs.list = undefined;
  stubs.menu = undefined;
  stubs.create.mockReset();
  stubs.tagAlbum = {
    id: 7,
    name: "Italy",
    parent: 2,
    ancestors: [{ id: 2, name: "Travel" }],
    children: [rome],
    grouped_photos: [],
  };
});

async function renderPage() {
  await import("./tags.$id");
  const AlbumTagGallery = defined(stubs.component, "the page component");
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider env="test">
        <AlbumTagGallery />
      </MantineProvider>
    );
  });
  return {
    container,
    async unmount() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

const query = (container: HTMLElement, testId: string) =>
  defined(container.querySelector<HTMLElement>(`[data-testid="${testId}"]`), testId);

describe("a nested tag's page", () => {
  it("shows its path, each step above it a link", async () => {
    const page = await renderPage();
    const path = query(page.container, "path");
    expect(path.querySelector("nav")?.getAttribute("aria-label")).toBe(i18n.t("tagalbum.path"));
    expect(Array.from(path.querySelectorAll("li")).map(li => li.textContent)).toEqual(["Tags", "Travel", "Italy"]);
    expect(Array.from(path.querySelectorAll("a")).map(a => a.getAttribute("href"))).toEqual([
      "/album/tags",
      "/album/tags/2",
    ]);
    await page.unmount();
  });

  it("shows the tags inside it as cards with their photos and tags, and a New tag card", async () => {
    const page = await renderPage();
    const banner = query(page.container, "banner");
    const card = defined(banner.querySelector("a"), "the Rome card");
    expect(card.getAttribute("href")).toBe("/album/tags/8");
    expect(card.textContent).toBe("Rome5 photos · 2 tags");
    expect(banner.querySelector("button")?.textContent).toBe(i18n.t("tagalbum.newtag"));
    await page.unmount();
  });

  it("creates a tag inside this one from the New tag card", async () => {
    const page = await renderPage();
    const banner = query(page.container, "banner");
    await act(async () => defined(banner.querySelector("button")).click());
    const input = defined(banner.querySelector<HTMLInputElement>("input"), "the new tag field");
    const setter = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
    await act(async () => {
      setter.call(input, "Rome");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(banner.textContent).toContain(i18n.t("tagalbum.tagalreadyexists", { name: "Rome" }));

    await act(async () => {
      setter.call(input, "Venice");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(stubs.create).toHaveBeenCalledWith({ name: "Venice", parent: 7 }, expect.anything());
    await page.unmount();
  });

  it("renames by clicking the title, and from the menu's Rename", async () => {
    const page = await renderPage();
    const title = defined(page.container.querySelector<HTMLButtonElement>("h1 button"), "the title");
    expect(title.textContent).toBe("Italy");
    await act(async () => title.click());
    expect(page.container.querySelector(`h1 input[aria-label="${i18n.t("tagalbum.renametag")}"]`)).not.toBeNull();
    await page.unmount();

    const again = await renderPage();
    await act(async () => defined(stubs.menu).onRename());
    expect(again.container.querySelector("h1 input")).not.toBeNull();
    await again.unmount();
  });

  it("tells the photo list it is this tag's page, for Remove from tag and Select all", async () => {
    const page = await renderPage();
    const list = defined(stubs.list);
    expect(list.albumID).toBe("7");
    expect(list.photosetQuery).toEqual({ tag: 7, show_all_stack_photos: true });
    expect(defined(stubs.menu).tag).toEqual({ id: 7, name: "Italy", parent: 2 });
    await page.unmount();
  });
});

describe("a tag with no photos", () => {
  it("explains itself and offers a way back to the tag it is inside", async () => {
    const page = await renderPage();
    const empty = query(page.container, "empty");
    expect(empty.querySelector("h2")?.textContent).toBe("This tag has no photos");
    expect(empty.querySelector("a")?.getAttribute("href")).toBe("/album/tags/2");
    expect(empty.textContent).toContain("Back to Travel");
    await page.unmount();
  });
});

describe("a tag that no longer exists", () => {
  it("says it is gone rather than empty", async () => {
    stubs.tagAlbum = undefined;
    stubs.isError = true;
    const page = await renderPage();
    expect(query(page.container, "empty").querySelector("h2")?.textContent).toBe("Tag not found");
    expect(stubs.menu).toBeUndefined();
    await page.unmount();
  });

  it("is not claimed when only a refetch failed", async () => {
    stubs.isError = true;
    const page = await renderPage();
    expect(query(page.container, "empty").querySelector("h2")?.textContent).toBe("This tag has no photos");
    await page.unmount();
  });
});
