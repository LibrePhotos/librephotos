import { MantineProvider } from "@mantine/core";
import { RouterProvider } from "@tanstack/react-router";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { createTestRouter, settle, type TestRouter } from "../../util/memoryRouter.test-utils";
import { setUpMantineDom } from "../modals/confirmModal.test-utils";
import { validateSearchPage } from "./searchFilter";
import { SearchFilterBar } from "./SearchFilterBar";
import { SearchFilterMenu } from "./SearchFilterMenu";
import { useFavoriteRating, useSearchNarrowing } from "./useSearchNarrowing";

const stubs = vi.hoisted(() => ({
  user: { rating_mode: "favorite", favorite_min_rating: 4 } as { rating_mode: string; favorite_min_rating: number },
}));

vi.mock("../../api_client/albums/hooks", () => {
  const list = (data: unknown) => () => ({ data, isLoading: false, isError: false });
  return {
    useFetchPeopleAlbumsQuery: list([
      { id: "3", name: "Anna", face_count: 12, face_url: "" },
      { id: "7", name: "Jonas", face_count: 40, face_url: "" },
      { id: "9", name: "Unknown - Other", face_count: 900, face_url: "" },
    ]),
    useFetchPlacesAlbumsQuery: list([
      { id: 1, title: "Porto", photo_count: 4 },
      { id: 2, title: "Lisbon", photo_count: 30 },
    ]),
    useFetchUserAlbumsQuery: list([{ id: 5, title: "Summer" }]),
    useFetchAutoAlbumsQuery: list([]),
    useFetchThingsAlbumsQuery: list([]),
    useUserPlacesQuery: list([]),
  };
});
vi.mock("../../api_client/search/hooks", () => ({
  useMetadataValuesQuery: (field: string) => ({
    data:
      field === "lens"
        ? [
            { value: "XF23mmF1.4 R", count: 1204 },
            { value: "XF56mmF1.2 R", count: 7 },
          ]
        : [{ value: "X-T5", count: 1300 }],
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("../../api_client/photos/hooks", () => ({ useFetchPhotoDetailsQuery: () => ({ data: undefined }) }));
vi.mock("../../api_client/tags/hooks", () => ({ useFetchTagsQuery: () => ({ data: [] }) }));
vi.mock("../../api_client/user/hooks", () => ({ useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }) }));

let root: Root;
let container: HTMLElement;
let router: TestRouter;

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  stubs.user = { rating_mode: "favorite", favorite_min_rating: 4 };
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

function Page() {
  const { filters, onSearchPage, change, clear } = useSearchNarrowing();
  const favoriteRating = useFavoriteRating();
  return (
    <>
      <SearchFilterMenu />
      {onSearchPage && (
        <SearchFilterBar
          filters={filters}
          favoriteRating={favoriteRating}
          onChange={change}
          onClear={clear}
          resultCount={12}
        />
      )}
    </>
  );
}

async function open(url: string) {
  router = createTestRouter(
    [
      ...["/", "/search", "/search/$query"].map(path => ({
        path,
        component: Page,
        validateSearch: validateSearchPage,
      })),
      { path: "/slow", component: Page, loader: () => new Promise<void>(() => {}) },
    ],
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

const nameOf = (element: Element) => element.getAttribute("aria-label") ?? element.textContent ?? "";
const buttons = () => [...document.querySelectorAll<HTMLElement>("button, a")];
const button = (name: string) =>
  defined(
    buttons().find(element => nameOf(element).startsWith(name)),
    `the ${name} button`
  );

async function click(name: string) {
  await act(async () => button(name).click());
  await settle(router);
}

const address = () => `${router.state.location.pathname}${decodeURIComponent(router.state.location.searchStr)}`;

it("keeps the filters of the search until the next page is there", async () => {
  await open("/search/beach?camera=X-T5");
  await act(async () => {
    router.history.push("/slow");
  });
  expect(router.state.location.pathname).toBe("/slow");
  expect(container.textContent).toContain("X-T5");
  expect(button("Clear all")).toBeDefined();
});

describe("the filter icon", () => {
  it("lists the photos taken with a lens without any search words", async () => {
    await open("/");
    await click("Filter");
    await click("Lens");
    expect(document.body.textContent).toContain("1,204");
    await click("XF23mmF1.4 R");

    expect(router.state.location.pathname).toBe("/search");
    expect(router.state.location.search).toEqual({ lens: "XF23mmF1.4 R" });
    expect(nameOf(button("Filter,"))).toContain("1 filter active");
  });

  it("offers the named people, those on most photos first", async () => {
    await open("/");
    await click("Filter");
    const people = buttons().filter(element => element.hasAttribute("aria-pressed"));
    expect(people.map(element => element.textContent)).toEqual(["Jonas40", "Anna12"]);
  });

  it("narrows the search that is open instead of starting a new one", async () => {
    await open("/search/beach?camera=X-T5");
    await click("Filter");
    await click("Type");
    await click("Videos");
    expect(router.state.location.pathname).toBe("/search/beach");
    expect(router.state.location.search).toEqual({ camera: "X-T5", media: "videos" });
  });
});

describe("the filter bar", () => {
  it("shows each active filter on its pill and takes it away with the cross", async () => {
    await open("/search/beach?person=[3,7]&has_location=false&rating_min=4");
    expect(nameOf(button("People:"))).toBe("People: Anna +1");
    expect(nameOf(button("Location:"))).toBe("Location: No location");
    expect(nameOf(button("Type:"))).toBe("Type: Favorites");

    await click("Remove filter: People");
    expect(router.state.location.search).toEqual({ has_location: false, rating_min: 4 });
    expect(button("People")).toBeDefined();
  });

  it("adds a second person to the first, and removes a picked one", async () => {
    await open("/search?person=[3]");
    await click("People:");
    await click("Jonas");
    expect(router.state.location.search).toEqual({ person: [3, 7] });
    await click("People:");
    await click("Anna");
    expect(router.state.location.search).toEqual({ person: [7] });
  });

  it("replaces a place by No location, as both can never be true", async () => {
    await open("/search?place=2");
    expect(nameOf(button("Location:"))).toBe("Location: Lisbon");
    await click("Location:");
    await click("No location");
    expect(router.state.location.search).toEqual({ has_location: false });
  });

  it("names the album a search is limited to", async () => {
    await open("/search/beach?album=5");
    expect(container.textContent).toContain("Album: Summer");
    await click("Remove filter: Album");
    expect(address()).toBe("/search/beach");
  });

  it("keeps the words when everything else is cleared", async () => {
    await open("/search/beach?camera=X-T5&media=videos&album=5&iso_min=800");
    await click("Clear all");
    expect(address()).toBe("/search/beach");
    expect(buttons().some(element => nameOf(element) === "Clear all")).toBe(false);
  });
});

describe("the More drawer", () => {
  it("counts its filters, and its reset leaves the pills alone", async () => {
    stubs.user = { rating_mode: "stars", favorite_min_rating: 4 };
    await open("/search?camera=X-T5&iso_min=800&iso_max=3200&rating_min=3");
    expect(nameOf(button("More,"))).toBe("More, 2");
    await click("More,");
    expect(button("Show 12 photos")).toBeDefined();

    await click("Reset");
    expect(router.state.location.search).toEqual({ camera: "X-T5" });
    await click("Show 12 photos");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
