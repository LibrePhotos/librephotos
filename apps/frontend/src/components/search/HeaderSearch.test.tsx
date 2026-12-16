import type { PlaceAlbumInfo, UserAlbumInfo } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { RouterProvider } from "@tanstack/react-router";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { createTestRouter, settle, type TestRouter } from "../../util/memoryRouter.test-utils";
import { readRecentSearches, recordRecentSearch } from "../../util/recentSearches";
import { setUpMantineDom } from "../modals/confirmModal.test-utils";
import { HeaderSearch } from "./HeaderSearch";
import { validateSearchPage } from "./searchFilter";

const stubs = vi.hoisted(() => ({
  places: [] as Partial<PlaceAlbumInfo>[],
  albums: [] as Partial<UserAlbumInfo>[],
  failed: false,
  refetch: vi.fn<() => Promise<unknown>>(),
  openPalette: vi.fn<() => void>(),
}));

vi.mock("@mantine/spotlight", () => ({ spotlight: { open: stubs.openPalette } }));
vi.mock("../../api_client/albums/hooks", () => {
  const list = (data: () => unknown) => () => ({ data: data(), isLoading: false, isError: false });
  return {
    useFetchPlacesAlbumsQuery: list(() => stubs.places),
    useFetchThingsAlbumsQuery: list(() => []),
    useFetchUserAlbumsQuery: list(() => stubs.albums),
    useFetchPeopleAlbumsQuery: () => ({ data: [], isLoading: false, isError: stubs.failed, refetch: stubs.refetch }),
    shownPeople: (people: { hidden: boolean }[]) => people.filter(person => !person.hidden),
  };
});
vi.mock("../../api_client/search/hooks/useSearchExamplesQuery", () => ({
  useSearchExamplesQuery: () => ({ data: [], isLoading: false, isError: false }),
}));
vi.mock("../../api_client/auth", () => ({ useAccessToken: () => ({ data: { access: { user_id: 1 } } }) }));
vi.mock("../../api_client/user/hooks", () => ({ useCurrentUserSelfDetailsQuery: () => ({ data: undefined }) }));

let root: Root;
let container: HTMLElement;
let router: TestRouter;

beforeAll(async () => {
  setUpMantineDom();
  Element.prototype.scrollIntoView = () => {};
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  localStorage.clear();
  stubs.places = [];
  stubs.albums = [];
  stubs.failed = false;
  stubs.refetch.mockReset();
  stubs.openPalette.mockReset();
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const Page = () => <HeaderSearch rightActions={<button type="button">filter</button>} />;

async function open(url: string) {
  router = createTestRouter(
    ["/", "/search", "/search/$query", "/album/places/$id", "/album/user/$id"].map(path => ({
      path,
      component: Page,
      validateSearch: validateSearchPage,
    })),
    url
  );
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider env="test">
        <RouterProvider router={router} />
      </MantineProvider>
    );
  });
  await settle(router);
}

const field = () => defined(container.querySelector("input"));
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const option = (label: string) => defined(options().find(row => row.textContent?.includes(label)));
const address = () => `${router.state.location.pathname}${router.state.location.searchStr}`;

async function type(text: string) {
  await act(async () => {
    field().focus();
    const setter = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
    setter.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(key: string, init: KeyboardEventInit = {}) {
  await act(async () => {
    field().dispatchEvent(new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true, ...init }));
  });
  await settle(router);
}

async function click(element: HTMLElement) {
  await act(async () => element.click());
  await settle(router);
}

const button = (label: string) =>
  defined([...document.querySelectorAll<HTMLElement>("button")].find(el => (el.ariaLabel ?? el.textContent) === label));

describe("the header's search field", () => {
  it("keeps the text when the list closes by Escape or by leaving the field", async () => {
    await open("/");
    await type("berlin");
    expect(options()).toHaveLength(1);

    await press("Escape");
    expect(options()).toHaveLength(0);
    expect(field().value).toBe("berlin");
    expect(document.activeElement).toBe(field());

    await type("berlin wall");
    expect(options()).toHaveLength(1);
    await act(async () => field().blur());
    expect(options()).toHaveLength(0);
    expect(field().value).toBe("berlin wall");
  });

  it("searches for the text on Enter and remembers it", async () => {
    await open("/");
    await type("50% off? #a/b");
    await press("Enter");

    expect(router.state.location.pathname).toBe("/search/50%25 off%3F %23a%2Fb");
    expect(field().value).toBe("50% off? #a/b");
    expect(readRecentSearches("1")).toEqual(["50% off? #a/b"]);
  });

  it("does nothing on Enter in an empty field or while a word is being composed", async () => {
    await open("/");
    await type("  ");
    await press("Enter");
    expect(address()).toBe("/");

    await type("東京");
    await press("Enter", { isComposing: true });
    expect(address()).toBe("/");
  });

  it("shows the page's term, and shows it again on Back", async () => {
    await open("/search/berlin");
    expect(field().value).toBe("berlin");

    await type("lisbon");
    await press("Enter");
    expect(address()).toBe("/search/lisbon");

    await act(async () => router.history.back());
    await settle(router);
    expect(field().value).toBe("berlin");
  });

  it("keeps the filters of the page for a new search, but not the photo it was like", async () => {
    await open("/search/berlin?camera=X-T5&media=videos&similar_to=11111111-1111-4111-8111-111111111111");
    await type("lisbon");
    await press("Enter");

    expect(router.state.location.search).toEqual({ camera: "X-T5", media: "videos" });
  });

  it("leaves one page to go back over when the same words are searched again", async () => {
    await open("/");
    await type("berlin");
    await press("Enter");
    await press("Enter");
    await press("Enter");
    expect(address()).toBe("/search/berlin");

    await act(async () => router.history.back());
    await settle(router);
    expect(address()).toBe("/");
    expect(field().value).toBe("");
  });

  it("names the highlighted suggestion to screen readers, also after more typing", async () => {
    stubs.places = [{ id: 7, title: "Lisbon", photo_count: 3, cover_photos: [], geolocation_level: 3 }];
    const named = () => document.getElementById(field().getAttribute("aria-activedescendant") ?? "none")?.textContent;
    await open("/");
    await type("lis");
    expect(named()).toBe(options()[0]?.textContent);

    await press("ArrowDown");
    expect(named()).toContain("Lisbon");

    await type("lisb");
    expect(named()).toBe(options()[0]?.textContent);

    await press("Escape");
    expect(field().hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("empties the field with the cross and leaves the search it belongs to", async () => {
    await open("/search/berlin");
    await act(async () => field().focus());
    await click(button("Clear"));
    expect(field().value).toBe("");
    expect(document.activeElement).toBe(field());
    expect(address()).toBe("/");
  });

  it("keeps the filters when the cross takes the words away", async () => {
    await open("/search/berlin?camera=X-T5");
    await click(button("Clear"));
    expect(address()).toBe("/search?camera=X-T5");
  });

  it("tells a place from an album with the same name", async () => {
    stubs.places = [{ id: 7, title: "Lisbon", photo_count: 3, cover_photos: [], geolocation_level: 3 }];
    stubs.albums = [{ id: 5, title: "Lisbon", photo_count: 9 }];
    await open("/");
    await type("lisbon");
    const [place, album] = options().filter(row => row.textContent?.startsWith("Lisbon"));

    await click(defined(album));
    expect(address()).toBe("/album/user/5");
    expect(field().value).toBe("");

    await type("lisbon");
    expect(place).toBeDefined();
    await click(defined(options().find(row => row.id.includes("place-7"))));
    expect(address()).toBe("/album/places/7");
  });

  it("picks a suggestion with the arrows and Enter", async () => {
    stubs.places = [{ id: 7, title: "Lisbon", photo_count: 3, cover_photos: [], geolocation_level: 3 }];
    await open("/");
    await type("lisbon");
    await press("ArrowDown");
    await press("Enter");
    expect(address()).toBe("/album/places/7");
  });

  it("offers the recent searches in an empty field, and forgets them on Clear", async () => {
    recordRecentSearch("1", "berlin");
    recordRecentSearch("2", "someone else's");
    await open("/");
    await act(async () => field().focus());
    expect(options().map(row => row.textContent)).toEqual(["berlin"]);

    await click(option("berlin"));
    expect(address()).toBe("/search/berlin");
    expect(field().value).toBe("berlin");

    await type("");
    await click(defined([...document.querySelectorAll("button")].find(el => el.textContent === "Clear")));
    expect(options()).toHaveLength(0);
    expect(readRecentSearches("1")).toEqual([]);
  });

  it("offers to load the suggestions again when a list failed", async () => {
    stubs.failed = true;
    await open("/");
    await type("berlin");
    await click(option(i18n.t("spotlight.suggestionsFailed")));
    expect(stubs.refetch).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("berlin");
  });

  it("opens the palette with Ctrl+K from inside the field", async () => {
    await open("/");
    await type("berlin");
    await press("k", { ctrlKey: true, code: "KeyK" });
    expect(stubs.openPalette).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("berlin");
  });
});
