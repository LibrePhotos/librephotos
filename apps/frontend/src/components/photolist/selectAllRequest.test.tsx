import { PigPhoto } from "@librephotos/api-client";
import type { SearchSort } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { createTestRouter, settle } from "../../util/memoryRouter.test-utils";
import { STORAGE_KEYS } from "../../util/storage";
import { validateSearchPage } from "../search/searchFilter";
import { useSearchResults } from "../search/useSearchResults";
import { PhotoListView } from "./PhotoListView";

type Sent = Readonly<{ path: string; body: unknown }>;
type RouteOptions = { component?: React.ComponentType };

const stubs = vi.hoisted(() => ({
  routes: {} as Record<string, RouteOptions>,
  answer: { results: [] as unknown[], count: undefined as number | undefined },
  sent: [] as { path: string; body: unknown }[],
  user: { id: 1, semantic_search_topk: 0, favorite_min_rating: 4, rating_mode: "favorite", image_scale: 1 },
}));

vi.mock("@tanstack/react-router", async importOriginal => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  createFileRoute: (path: string) => (options: RouteOptions) => {
    stubs.routes[path] = options;
    return {};
  },
}));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user, isLoading: false, isError: false }),
}));
vi.mock("../../api_client/user/hooks/usePhotoOrder", async importOriginal => ({
  ...(await importOriginal<typeof import("../../api_client/user/hooks/usePhotoOrder")>()),
  usePhotoOrder: () => ({ order: "newest", ready: true }),
}));
vi.mock("../demo/useDemoSite", () => ({ useDemoSite: () => null }));
vi.mock("../../util/util", async importOriginal => ({
  ...(await importOriginal<typeof import("../../util/util")>()),
  copyToClipboard: () => true,
}));
vi.mock("../react-pig", () => ({ default: () => null }));
vi.mock("./FileActionItems", () => ({ FileActionItems: () => null, SelectionFileItems: () => null }));
vi.mock("./PhotoListDialogs", () => ({ PhotoListDialogs: () => null }));

const photo = (n: number) =>
  PigPhoto.parse({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    image_hash: `hash-${n}`,
    aspectRatio: 1,
    size: 1000 - n,
  });

async function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input, "http://localhost");
  if (init?.method === "POST") {
    const body: unknown = typeof init.body === "string" ? JSON.parse(init.body) : null;
    stubs.sent.push({ path: url.pathname, body });
    return Response.json({ count: 0, updated: [], not_updated: [], status: true, results: [] });
  }
  if (!url.pathname.endsWith("/photos/searchlist/")) return Response.json({ results: [] });
  return Response.json(stubs.answer);
}

let root: Root | null = null;

function SearchPage() {
  return <PhotoListView {...useSearchResults("")} />;
}

function VideosPage() {
  const Page = defined(stubs.routes["/_protected/videos"]?.component);
  return <Page />;
}

async function open(page: () => React.JSX.Element, url: string) {
  const router = createTestRouter([{ path: "/$", component: page, validateSearch: validateSearchPage }], url);
  const host = document.createElement("div");
  document.body.appendChild(host);
  const hostRoot = createRoot(host);
  root = hostRoot;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    hostRoot.render(
      <QueryClientProvider client={queryClient}>
        <MantineProvider env="test">
          <RouterProvider router={router} />
        </MantineProvider>
      </QueryClientProvider>
    );
  });
  await settle(router);
  await vi.waitFor(() => button("Select"));
}

function button(label: string): HTMLButtonElement {
  const buttons = Array.from(document.body.querySelectorAll("button"));
  const found = buttons.find(el => el.textContent?.trim() === label || el.getAttribute("aria-label") === label);
  return defined(found ?? buttons.find(el => el.textContent?.startsWith(label)), `the button ${label}`);
}

const press = (label: string) => act(async () => button(label).click());
const barText = () => defined(document.body.querySelector('[role="toolbar"] [aria-live]')).textContent;

async function selectAllThen(...labels: string[]): Promise<Sent> {
  for (const label of labels) await press(label);
  await vi.waitFor(() => expect(stubs.sent).toHaveLength(1));
  return defined(stubs.sent[0]);
}

function sortBy(key: string, sort: SearchSort) {
  localStorage.setItem(key, JSON.stringify(sort));
}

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
  await import("../../routes/_protected/videos");
}, 60_000);

beforeEach(() => {
  vi.stubGlobal("fetch", answer);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  stubs.sent = [];
  stubs.user.semantic_search_topk = 0;
  localStorage.clear();
  vi.unstubAllGlobals();
});

const LISTED = ["hash-1", "hash-2"];
const TRASH = "/api/photosedit/setdeleted/";

describe("Select all on a list that shows only a part of the matches", () => {
  beforeEach(() => {
    stubs.answer = { results: [photo(1), photo(2)], count: 3 };
  });

  it.each([
    [["Move to trash"], TRASH],
    [["Favorite"], "/api/photosedit/favorite/"],
    [["Hide"], "/api/photosedit/hide/"],
    [["Archive"], "/api/photosedit/archive/"],
    [["Make public"], "/api/photosedit/makepublic/"],
    [["Mark as", "Document"], "/api/photosedit/category/"],
  ])("%s takes the photos the size sort lists, not every match", async (labels, path) => {
    sortBy(STORAGE_KEYS.photoSortSearch, "largest");
    await open(SearchPage, "/search?rating_min=4");
    await press("Select");
    await press("Select the loaded photos");

    expect(barText()).toBe("2 of 3 selected");
    const sent = await selectAllThen("Photo actions", ...labels);
    expect(sent.path).toBe(path);
    expect(sent.body).toMatchObject({ image_hashes: LISTED });
    expect(sent.body).not.toHaveProperty("select_all");
  });

  it("takes the listed photos of the Videos page in size order", async () => {
    sortBy(STORAGE_KEYS.photoSortVideos, "largest");
    await open(VideosPage, "/videos");
    await press("Select");
    await press("Select the loaded photos");

    expect(barText()).toBe("2 of 3 selected");
    const sent = await selectAllThen("Photo actions", "Move to trash");
    expect(sent).toEqual({ path: TRASH, body: { image_hashes: LISTED, deleted: true } });
  });

  it("takes the listed photos of a filter that semantic search cuts off", async () => {
    stubs.user.semantic_search_topk = 100;
    await open(SearchPage, "/search?rating_min=4");
    await press("Select");
    await press("Select the loaded photos");

    expect(barText()).toBe("2 of 3 selected");
    const sent = await selectAllThen("Photo actions", "Move to trash");
    expect(sent).toEqual({ path: TRASH, body: { image_hashes: LISTED, deleted: true } });
  });
});

describe("Select all on a list that shows every match", () => {
  beforeEach(() => {
    stubs.answer = { results: [photo(1), photo(2)], count: 2 };
  });

  it("sends the filters of a search by size", async () => {
    sortBy(STORAGE_KEYS.photoSortSearch, "largest");
    await open(SearchPage, "/search?rating_min=4");
    await press("Select");
    await press("Select all");

    expect(barText()).toBe("All 2 selected");
    const sent = await selectAllThen("Photo actions", "Move to trash");
    expect(sent.body).toEqual({
      select_all: true,
      query: { rating_min: 4, show_all_stack_photos: true },
      excluded_hashes: [],
      deleted: true,
    });
  });

  it("reaches the stacked videos the size order lists too", async () => {
    sortBy(STORAGE_KEYS.photoSortVideos, "largest");
    await open(VideosPage, "/videos");
    await press("Select");
    await press("Select all");

    const sent = await selectAllThen("Photo actions", "Move to trash");
    expect(sent.body).toEqual({
      select_all: true,
      query: { video: true, show_all_stack_photos: true },
      excluded_hashes: [],
      deleted: true,
    });
  });
});
