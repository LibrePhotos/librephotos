/**
 * The grid header's counter glued a number to a fixed plural ("1 days",
 * "1 photos", and "4 photos" on the Videos page), and the title's view
 * switcher was an h2 that could only be opened with a mouse.
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { DefaultHeader } from "./DefaultHeader";

const route = vi.hoisted(() => ({ pathname: "/", isAdmin: false, scanDirectory: "/data" }));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => {},
  useRouter: () => ({ state: { location: { pathname: route.pathname } } }),
}));
vi.mock("../../api_client/auth/hooks", () => ({
  useAccessToken: () => ({ data: { access: { user_id: 1, is_admin: route.isAdmin, name: "admin" } } }),
}));
vi.mock("../../api_client/user/hooks", () => ({
  useFetchUserSelfDetailsQuery: () => ({ data: { scan_directory: route.scanDirectory } }),
}));
vi.mock("../setup/PhotoFolderModal", () => ({ PhotoFolderModal: () => null }));
vi.mock("../../api_client/duplicates", () => ({ useDuplicateStatsQuery: () => ({ data: undefined }) }));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function render(props: Partial<React.ComponentProps<typeof DefaultHeader>>) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    defined(root).render(
      <MantineProvider env="test">
        <DefaultHeader
          loading={false}
          numPhotosetItems={1}
          numPhotos={1}
          title="Photos"
          additionalSubHeader={null}
          dayHeaderPrefix=""
          date=""
          {...props}
        />
      </MantineProvider>
    );
  });
  return container;
}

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
  root = null;
  container = null;
  route.pathname = "/";
  route.isAdmin = false;
  route.scanDirectory = "/data";
});

describe("DefaultHeader counter", () => {
  it("uses the singular for one photo", async () => {
    expect((await render({ numPhotosetItems: 1, numPhotos: 1 })).textContent).toContain("1 photo");
    expect(defined(container).textContent).not.toContain("1 photos");
  });

  it("pluralises days and photos", async () => {
    expect((await render({ numPhotosetItems: 1, numPhotos: 3 })).textContent).toContain("3 photos · 1 day");
  });

  it("counts videos as videos", async () => {
    expect((await render({ numPhotosetItems: 2, numPhotos: 4, countsVideos: true })).textContent).toContain(
      "4 videos · 2 days"
    );
  });

  it("counts only the days with a date, not the group without one", async () => {
    expect((await render({ numPhotosetItems: 3, numDatedDays: 2, numPhotos: 9 })).textContent).toContain(
      "9 photos · 2 days"
    );
    const undated = (await render({ numPhotosetItems: 1, numDatedDays: 0, numPhotos: 4 })).textContent;
    expect(undated).toContain("4 photos");
    expect(undated).not.toContain("day");
  });

  it("leaves out the days when every item is its own group", async () => {
    const text = (await render({ numPhotosetItems: 5, numPhotos: 5 })).textContent;
    expect(text).toContain("5 photos");
    expect(text).not.toContain("day");
  });

  it("says when the days are oldest first (#2712)", async () => {
    expect((await render({ numPhotosetItems: 2, numPhotos: 3, oldestFirst: true })).textContent).toContain(
      "3 photos · 2 days · Oldest first"
    );
  });

  it("counts every match and says how many are shown when a size sort is capped", async () => {
    const text = (
      await render({ numPhotosetItems: 1000, numPhotos: 1000, sizeCap: { sort: "largest", shown: 1000, total: 4321 } })
    ).textContent;
    expect(text).toContain("4,321 photos · 1,000 largest shown");
    expect(text).not.toContain("1,000 photos");
  });

  it("names the smallest and counts videos as videos in a capped size sort", async () => {
    const text = (
      await render({
        numPhotosetItems: 2,
        numPhotos: 2,
        countsVideos: true,
        sizeCap: { sort: "smallest", shown: 2, total: 3 },
      })
    ).textContent;
    expect(text).toContain("3 videos · 2 smallest shown");
  });

  it("groups the digits of large counts", async () => {
    expect((await render({ numPhotosetItems: 1200, numPhotos: 25123 })).textContent).toContain(
      "25,123 photos · 1,200 days"
    );
  });
});

describe("DefaultHeader view switcher", () => {
  it("opens from a button inside the heading, so the keyboard can reach it", async () => {
    const el = await render({});
    const heading = defined(el.querySelector("h1"));
    const button = heading.querySelector("button");

    expect(button).not.toBeNull();
    expect(defined(button).getAttribute("aria-haspopup")).toBe("menu");
    expect(heading.textContent).toContain("Photos");
  });

  it("lists the photo pages, and none that only filters the photos", async () => {
    route.pathname = "/recent";
    const el = await render({ title: "Recently Added" });
    await act(async () => defined(el.querySelector<HTMLButtonElement>("h1 button")).click());

    const items = [...document.querySelectorAll('[role="menuitem"]')];
    expect(items.map(item => item.textContent)).toEqual([
      "Photos",
      "Recently added",
      "Memories",
      "Hidden",
      "Archive",
      "My public photos",
      "Duplicates",
      "Stacks",
    ]);
    const current = items.filter(item => item.querySelector(".tabler-icon-check"));
    expect(current.map(item => item.textContent)).toEqual(["Recently added"]);
  });
});

describe("DefaultHeader on an empty timeline", () => {
  it("welcomes an admin without a scan directory instead of showing the header", async () => {
    route.isAdmin = true;
    route.scanDirectory = "";
    const el = await render({ numPhotosetItems: 0, numPhotos: 0 });

    expect(el.textContent).toContain(i18n.t("defaultheader.gettingstarted"));
    expect(el.querySelector("h1")).toBeNull();
  });

  it("keeps the header for a user who is not an admin", async () => {
    route.scanDirectory = "";
    const el = await render({ numPhotosetItems: 0, numPhotos: 0 });

    expect(el.textContent).not.toContain(i18n.t("defaultheader.gettingstarted"));
    expect(el.querySelector("h1")).not.toBeNull();
  });
});

describe("DefaultHeader date", () => {
  it("shows the day of a one-day list beside the title", async () => {
    const el = await render({ date: "2026-10-13T10:00:00Z", dayHeaderPrefix: "Added on " });

    expect(el.textContent).toContain("Added on ");
    expect(el.textContent).toContain("2026");
  });

  it("shows a date it cannot read as it came", async () => {
    const el = await render({ date: "someday" });

    expect(el.textContent).toContain("someday");
  });
});

describe("DefaultHeader title badge", () => {
  it("sits after the title, inside the heading", async () => {
    route.pathname = "/album/user/7";
    const el = await render({ title: "Lisbon 2026", titleBadge: <span data-testid="badge">Locked</span> });

    expect(defined(el.querySelector("h1")).textContent).toBe("Lisbon 2026Locked");
    expect(el.querySelector('h1 [data-testid="badge"]')).not.toBeNull();
  });
});
