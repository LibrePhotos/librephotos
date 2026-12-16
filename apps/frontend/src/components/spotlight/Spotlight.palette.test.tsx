import { MantineProvider } from "@mantine/core";
import { spotlight } from "@mantine/spotlight";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { setUpMantineDom } from "../modals/confirmModal.test-utils";
import { SpotlightProvider } from "./Spotlight";

const stubs = vi.hoisted(() => ({ search: vi.fn<() => void>(), retry: vi.fn<() => void>() }));

vi.mock("./useSpotlightActions", () => ({
  AVATAR_SIZE: 28,
  SEARCH_FAILED_ID: "search-failed",
  useSpotlightActions: (query: string) => ({
    actions: [
      {
        group: "Search",
        actions: [
          { id: "search", label: `Search for ${query}`, onClick: stubs.search, keywords: query },
          {
            id: "search-failed",
            label: "Try again",
            onClick: stubs.retry,
            keywords: query,
            closeSpotlightOnTrigger: false,
          },
        ],
      },
    ],
    filterOptions: () => {},
    deleteMissingConfirm: { opened: false, close: () => {} },
  }),
}));
vi.mock("../../api_client/photos/hooks", () => ({ useDeleteMissingPhotosMutation: () => ({ mutate: () => {} }) }));
vi.mock("../../api_client/stats/hooks", () => ({ useFetchCountStatsQuery: () => ({ data: undefined }) }));
vi.mock("../settings/MissingPhotosBadge", () => ({ MissingPhotosConfirmText: () => null }));

let root: Root;

beforeAll(async () => {
  setUpMantineDom();
  Element.prototype.scrollIntoView = () => {};
  await i18n.changeLanguage("en");
});

beforeEach(async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MantineProvider>
        <SpotlightProvider />
      </MantineProvider>
    )
  );
});

afterEach(async () => {
  await act(async () => spotlight.close());
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

const pause = () => act(async () => new Promise(resolve => setTimeout(resolve, 400)));
const field = () => defined(document.querySelector<HTMLInputElement>("input[placeholder]"));
const action = (label: string) =>
  defined([...document.querySelectorAll("button")].find(element => element.textContent?.startsWith(label)));

async function open() {
  await act(async () => spotlight.open());
  await pause();
}

async function type(text: string) {
  await act(async () => {
    const setter = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
    setter.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function close() {
  await act(async () => spotlight.close());
  await pause();
}

describe("the palette's text", () => {
  it("is still there after closing it without choosing anything", async () => {
    await open();
    await type("berlin");
    await close();
    await open();
    expect(field().value).toBe("berlin");
  });

  it("is gone once something was chosen", async () => {
    await open();
    await type("berlin");
    await act(async () => action("Search for").click());
    await pause();
    expect(stubs.search).toHaveBeenCalledTimes(1);
    await open();
    expect(field().value).toBe("");
  });

  it("stays while a failed list is asked for again", async () => {
    await open();
    await type("berlin");
    await act(async () => action("Try again").click());
    expect(stubs.retry).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("berlin");
    await close();
    await open();
    expect(field().value).toBe("berlin");
  });
});
