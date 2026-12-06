/**
 * The Folders page drew its "no folders" message inside the virtual grid, which
 * renders no cells at all for an empty list: the page was blank under its
 * header. The leading "-" keeps the router plugin from taking this for a route.
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../../i18n";

const stubs = vi.hoisted(() => ({
  component: undefined as React.ComponentType | undefined,
  folders: { subfolders: [] as unknown[], isLoading: false, isFetching: false },
  // The query behind the list, which answered: nothing failed
  query: { isError: false, isFetching: false, data: { pages: [] }, refetch: () => Promise.resolve() },
}));

vi.mock("../../../components/preparation/LibraryEmptyState", async () => ({
  LibraryEmptyState: (await import("../../../components/common/EmptyState")).EmptyState,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options?: { component?: React.ComponentType }) => {
    stubs.component = options?.component;
    return {};
  },
  useNavigate: () => () => {},
  Link: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  // No saved scroll position: the grid starts at the top
  useElementScrollRestoration: () => undefined,
}));
vi.mock("../../../api_client/albums/hooks", () => ({
  useAllFolderSubfolders: () => ({ ...stubs.folders, query: stubs.query }),
}));

let root: Root | undefined;
let container: HTMLDivElement;

beforeAll(async () => {
  // jsdom has no matchMedia, MantineProvider needs it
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

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
});

async function renderPage() {
  await import("./folder.index");
  const AlbumFolder = stubs.component;
  if (!AlbumFolder) throw new Error("folder.index handed no component to createFileRoute");
  container = document.createElement("div");
  document.body.appendChild(container);
  const pageRoot = createRoot(container);
  root = pageRoot;
  await act(async () => {
    pageRoot.render(
      <MantineProvider>
        <AlbumFolder />
      </MantineProvider>
    );
  });
}

describe("the Folders page", () => {
  it("explains an empty folder list", async () => {
    stubs.folders = { subfolders: [], isLoading: false, isFetching: false };
    await renderPage();

    expect(container.textContent).toContain("0 folders with photos");
    expect(container.querySelector("h3")?.textContent).toBe("No folders with photos");
  });

  it("says 1 photo, not 1 photos, under a folder of one", async () => {
    stubs.folders = {
      subfolders: [
        { name: "single", path: "/photos/single", photo_count: 1 },
        { name: "trip", path: "/photos/trip", photo_count: 3 },
      ],
      isLoading: false,
      isFetching: false,
    };
    await renderPage();

    expect(container.textContent).toContain("1 photo");
    expect(container.textContent).not.toContain("1 photos");
    expect(container.textContent).toContain("3 photos");
  });

  it("shows each folder's newest photo with a folder badge, the icon without one (#2233)", async () => {
    stubs.folders = {
      subfolders: [
        { name: "trip", path: "/photos/trip", photo_count: 3, cover_photo: { image_hash: "newest", video: false } },
        // An older server sends no cover
        { name: "old", path: "/photos/old", photo_count: 2 },
      ],
      isLoading: false,
      isFetching: false,
    };
    await renderPage();

    const images = Array.from(container.querySelectorAll("img"));
    expect(images.map(image => image.getAttribute("src"))).toEqual([expect.stringContaining("newest")]);
    // One badge on the cover and one icon tile: both folder icons, neither announced
    const icons = container.querySelectorAll("svg.tabler-icon-folder");
    expect(icons.length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector("[aria-hidden] svg.tabler-icon-folder")).not.toBeNull();
  });

  it("does not claim there are none while the first answer is out", async () => {
    stubs.folders = { subfolders: [], isLoading: true, isFetching: true };
    await renderPage();

    expect(container.querySelector("h3")).toBeNull();
  });
});
