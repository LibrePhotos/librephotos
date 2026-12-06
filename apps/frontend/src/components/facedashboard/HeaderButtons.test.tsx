/**
 * The faces toolbar: its select button counts the selection in one translated sentence (#2201),
 * and the controls follow the tab (#127, #2237). Sort and Filter are a menu and a popover, so a
 * test opens them first.
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { NOTHING_TO_CONFIRM } from "./confirmPlan";
import { FacesTab } from "./facesTab";
import { HeaderButtons } from "./HeaderButtons";
import type { FaceSelection } from "./hooks/useVirtualizedGrid";
import { SelectionToolbar } from "./SelectionToolbar";

const stubs = vi.hoisted(() => ({
  tab: "labeled" as string,
  train: vi.fn<() => void>(),
  showGuide: vi.fn<() => void>(),
}));

vi.mock("@tanstack/react-router", () => ({
  getRouteApi: () => ({
    useSearch: () => ({
      tab: stubs.tab,
      method: "clustering",
      orderBy: "confidence",
      minConfidence: 0.7,
      personOrder: "name",
    }),
  }),
  useNavigate: () => () => {},
}));
vi.mock("../../api_client/albums/hooks", () => ({
  useDeletePersonGroupMutation: () => ({ mutate: () => {}, isPending: false }),
}));
vi.mock("../../api_client/faces", () => ({
  useTrainFacesMutation: () => ({ mutate: stubs.train, isPending: false }),
}));

let root: Root;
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
  // The toolbar's Selects measure themselves; jsdom has no ResizeObserver
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  stubs.tab = "labeled";
  stubs.train.mockReset();
  stubs.showGuide.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const faces = (count: number): FaceSelection[] =>
  Array.from({ length: count }, (_, i) => ({ face_id: i + 1, face_url: null }));

async function renderToolbar(
  selectedFaces: FaceSelection[],
  deleteFaces = () => {},
  showGuide: (() => void) | null = stubs.showGuide
) {
  await act(async () =>
    root.render(
      // env="test": no transitions or portals, so the dialog renders in place
      <MantineProvider env="test">
        <HeaderButtons
          selection={
            selectedFaces.length > 0 ? (
              <SelectionToolbar
                tab={FacesTab.parse(stubs.tab)}
                count={selectedFaces.length}
                plan={NOTHING_TO_CONFIRM}
                docked={false}
                single={null}
                actions={{
                  clear: () => {},
                  confirm: () => {},
                  reject: () => {},
                  name: () => {},
                  remove: deleteFaces,
                  restore: () => {},
                }}
              />
            ) : null
          }
          allCollapsed
          toggleAllCollapsed={() => {}}
          canCollapse
          personGroups={[]}
          groupId={undefined}
          showGuide={showGuide ?? undefined}
        />
      </MantineProvider>
    )
  );
}

const buttonLabelled = (label: string) =>
  defined(document.body.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`));
const buttonWithText = (text: string) =>
  defined([...document.body.querySelectorAll("button")].find(button => button.textContent === text));

describe("the faces toolbar", () => {
  it("counts the selection in one sentence", async () => {
    await renderToolbar(faces(1));
    expect(buttonWithText("1 selected")).toBeDefined();

    await renderToolbar(faces(1234));
    expect(buttonWithText("1,234 selected")).toBeDefined();
  });

  it("finds more photos of the people who have a name, and explains how naming works", async () => {
    await renderToolbar([]);
    await act(async () => buttonLabelled("Find more photos of these people").click());
    expect(stubs.train).toHaveBeenCalledOnce();

    await act(async () => buttonLabelled(i18n.t("moreactions")).click());
    await act(async () => buttonWithText("How naming people works").click());
    expect(stubs.showGuide).toHaveBeenCalledOnce();
  });

  it("does not offer the explanation while there is nobody to name", async () => {
    await renderToolbar([], undefined, null);
    await act(async () => buttonLabelled(i18n.t("moreactions")).click());
    expect(container.textContent).toContain("Expand all groups");
    expect(container.textContent).not.toContain("How naming people works");
  });

  it("does not offer to move faces to the tab they are on", async () => {
    const reject = `button[aria-label='${i18n.t("facesdashboard.rejectselected", { group: i18n.t("settings.unknown") })}']`;
    await renderToolbar(faces(1));
    expect(container.querySelector(reject)).not.toBeNull();

    stubs.tab = "unknown";
    await renderToolbar(faces(1));
    expect(container.querySelector(reject)).toBeNull();
  });

  it("offers the analysis method and the confidence only on the Inferred tab", async () => {
    await renderToolbar([]);
    await act(async () => buttonWithText(i18n.t("facesdashboard.filter")).click());
    expect(container.querySelector("input[inputmode]")).toBeNull();

    stubs.tab = "inferred";
    await renderToolbar([]);
    expect(container.querySelector("input[inputmode]")).not.toBeNull();
  });

  it("shows the selection's actions only while faces are selected", async () => {
    await renderToolbar([]);
    expect(
      document.body.querySelector(`button[aria-label="${i18n.t("facesdashboard.explanationdeleting")}"]`)
    ).toBeNull();

    await renderToolbar(faces(1));
    expect(buttonLabelled(i18n.t("facesdashboard.explanationdeleting"))).toBeDefined();
    expect([...document.body.querySelectorAll("button")].some(button => button.textContent === "Sort")).toBe(false);
  });

  it("asks before deleting the selected faces", async () => {
    const deleteFaces = vi.fn<() => void>();
    await renderToolbar(faces(2), deleteFaces);

    await act(async () => buttonLabelled(i18n.t("facesdashboard.explanationdeleting")).click());
    await act(async () => buttonWithText(i18n.t("confirmdialog.deletefaces.confirm", { count: 2 })).click());

    expect(deleteFaces).toHaveBeenCalledOnce();
  });

  it("orders the people by name, by face count or with similar faces together (#622)", async () => {
    await renderToolbar([]);
    await act(async () => buttonWithText(i18n.t("facesdashboard.sort")).click());

    const orders = [...container.querySelectorAll('[role="menuitemradio"]')].map(item => item.textContent);
    expect(orders).toEqual(expect.arrayContaining(["A–Z", "Most faces", "Similar faces together"]));
  });

  it("sorts the faces surest, oldest or newest first (#3000)", async () => {
    await renderToolbar([]);
    await act(async () => buttonWithText(i18n.t("facesdashboard.sort")).click());

    const orders = [...container.querySelectorAll('[role="menuitemradio"]')].map(item => item.textContent);
    expect(orders).toEqual(expect.arrayContaining(["Surest first", "Oldest first", "Newest first"]));
  });

  it("trains the faces", async () => {
    await renderToolbar([]);
    await act(async () => buttonWithText(i18n.t("facesdashboard.train")).click());
    expect(stubs.train).toHaveBeenCalledOnce();
  });
});
