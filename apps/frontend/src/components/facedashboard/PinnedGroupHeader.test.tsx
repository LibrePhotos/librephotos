import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompletePersonFace } from "../../api_client/faces/types";
import i18n from "../../i18n";
import { faceGridLayout, headerRowHeight } from "./faceGridRows";
import { HeaderComponent } from "./HeaderComponent";
import { PinnedGroupHeader } from "./PinnedGroupHeader";
import { createScrollTopStore } from "./scrollTopStore";

type HeaderProps = React.ComponentProps<typeof HeaderComponent>;

vi.mock("@tanstack/react-router", () => ({
  getRouteApi: () => ({ useSearch: () => ({ tab: "inferred" }) }),
}));
vi.mock("../../api_client/albums/hooks", () => ({
  useRenamePersonAlbumMutation: () => ({ mutate: vi.fn<(...args: unknown[]) => void>() }),
  useDeletePersonAlbumMutation: () => ({ mutate: vi.fn<(...args: unknown[]) => void>() }),
  useFetchPeopleAlbumsQuery: () => ({ data: [] }),
  useMergePersonMutation: () => ({ mutate: vi.fn<(...args: unknown[]) => void>(), isPending: false }),
}));
vi.mock("../../api_client/faces/hooks", () => ({
  useSetFacesPersonLabelMutation: () => ({ mutate: vi.fn<(...args: unknown[]) => void>() }),
  useRestoreFacesMutation: () => ({ mutate: vi.fn<(...args: unknown[]) => void>() }),
}));

const LAYOUT = faceGridLayout(1184);
const HEADER = headerRowHeight(LAYOUT, {});

const face = (id: number) => ({
  id,
  image: `/f${id}.jpg`,
  face_url: `/f${id}.jpg`,
  photo: `p${id}`,
  person_label_probability: 0.9,
  isTemp: false,
});

const ANNA: CompletePersonFace = {
  id: 7,
  name: "Anna",
  kind: "USER",
  face_count: 12,
  faces: Array.from({ length: 12 }, (_unused, index) => face(index + 1)),
};

let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;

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
  globalThis.ResizeObserver = class {
    observe() {}

    unobserve() {}

    disconnect() {}
  };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
}, 60000);

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function header(pinned: boolean) {
  return (
    <HeaderComponent
      cell={ANNA}
      style={{}}
      pinned={pinned}
      selectedFaces={[]}
      setSelectedFaces={vi.fn<HeaderProps["setSelectedFaces"]>()}
      onToggleCollapse={vi.fn<() => void>()}
      coverUrl={undefined}
      takeFocus={false}
      onFocused={vi.fn<() => void>()}
      groupLoads={undefined}
    />
  );
}

const focusable = () => Array.from(container.querySelectorAll<HTMLElement>("button, input"));

describe("the pinned header of a long open group", () => {
  const spans = [{ group: ANNA, top: 100, bottom: 600 }];

  async function renderPinned(scrollTop: number, hiddenFor: number | null = null) {
    const store = createScrollTopStore();
    store.set(scrollTop);
    await act(async () => {
      root.render(
        <MantineProvider env="test">
          <PinnedGroupHeader
            spans={spans}
            layout={LAYOUT}
            scrollTop={store}
            renderHeader={() => header(true)}
            hiddenFor={hiddenFor}
          />
        </MantineProvider>
      );
    });
    return store;
  }

  const pinned = () => container.querySelector<HTMLElement>("[data-pinned-group-id]");

  it("shows nothing while the group's own header is on screen", async () => {
    await renderPinned(100);

    expect(pinned()).toBeNull();
  });

  it("shows the group's header at the top once it scrolls out, and follows the scroll", async () => {
    const store = await renderPinned(0);
    expect(pinned()).toBeNull();

    await act(async () => store.set(300));
    expect(pinned()?.dataset.pinnedGroupId).toBe(String(ANNA.id));
    expect(pinned()?.textContent).toContain("Anna");
    expect(pinned()?.style.transform).toBe("translateY(0px)");
    expect(pinned()?.style.height).toBe(`${HEADER}px`);

    await act(async () => store.set(600 - HEADER + 10));
    expect(pinned()?.style.transform).toBe("translateY(-10px)");

    await act(async () => store.set(600));
    expect(pinned()).toBeNull();
  });

  it("steps aside while the keyboard is in the group's own header, so its focus ring shows", async () => {
    await renderPinned(300, ANNA.id);
    expect(pinned()).toBeNull();

    await renderPinned(300, 99);
    expect(pinned()).not.toBeNull();
  });

  it("is a copy for the pointer: hidden from screen readers and out of the tab order", async () => {
    await renderPinned(300);

    expect(pinned()?.getAttribute("aria-hidden")).toBe("true");
    expect(focusable().length).toBeGreaterThanOrEqual(4);
    expect(focusable().filter(element => element.tabIndex !== -1)).toEqual([]);
  });
});

describe("the group header in its own row", () => {
  it("keeps its controls in the tab order", async () => {
    await act(async () => {
      root.render(<MantineProvider env="test">{header(false)}</MantineProvider>);
    });

    expect(focusable().length).toBeGreaterThanOrEqual(4);
    expect(focusable().filter(element => element.tabIndex === -1)).toEqual([]);
  });
});
