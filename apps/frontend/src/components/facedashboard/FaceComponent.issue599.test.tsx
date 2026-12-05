/**
 * https://github.com/LibrePhotos/librephotos/issues/599
 *
 *   "confirm", "wrong match" and "delete face" buttons per face in the "inferred" view.
 *
 * Each face gets a one-click Confirm (only where its group is a named person) and a ⋮ menu with
 * the wrong match, Label as…, Show photo and Delete. The face itself is a button, so the keyboard
 * reaches every face (#2228).
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompletePersonFace } from "../../api_client/faces/types";
import i18n from "../../i18n";
import type { FaceActionHandlers } from "./faceActionRules";
import { FaceComponent } from "./FaceComponent";
import type { FacesTab } from "./facesTab";
import type { FaceCell } from "./hooks/useVirtualizedGrid";

vi.mock("@tanstack/react-router", () => ({
  getRouteApi: () => ({ useSearch: () => ({ tab: "inferred" }) }),
}));

type Props = React.ComponentProps<typeof FaceComponent>;

const FACE: FaceCell = {
  id: 5,
  image: "/media/faces/5.jpg",
  face_url: "/media/faces/5.jpg",
  photo: "abc",
  person: null,
  person_name: "Unknown - Other",
  person_label_probability: 0.87,
};

function group(name: string, kind: string): CompletePersonFace {
  return { id: 1, name, kind, face_count: 1, faces: [FACE] };
}

const ANNA = group("Anna", "USER");

let root: Root;
let container: HTMLDivElement;
let actions: { [K in keyof FaceActionHandlers]: ReturnType<typeof vi.fn<FaceActionHandlers[K]>> };
let handleClick: ReturnType<typeof vi.fn<Props["handleClick"]>>;
let handleShowClick: ReturnType<typeof vi.fn<Props["handleShowClick"]>>;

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

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  actions = {
    confirm: vi.fn<FaceActionHandlers["confirm"]>(),
    rejectMatch: vi.fn<FaceActionHandlers["rejectMatch"]>(),
    labelAs: vi.fn<FaceActionHandlers["labelAs"]>(),
    remove: vi.fn<FaceActionHandlers["remove"]>(),
    restore: vi.fn<FaceActionHandlers["restore"]>(),
  };
  handleClick = vi.fn<Props["handleClick"]>();
  handleShowClick = vi.fn<Props["handleShowClick"]>();
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

type Options = {
  of?: CompletePersonFace;
  tab?: FacesTab;
  selectMode?: boolean;
  pending?: boolean;
  isSelected?: boolean;
};

async function renderFace({
  of = ANNA,
  tab = "inferred",
  selectMode = false,
  pending = false,
  isSelected = false,
}: Options = {}) {
  await act(async () => {
    root.render(
      // env="test": no transitions or portals, so the menu renders in place
      <MantineProvider env="test">
        <FaceComponent
          cell={FACE}
          group={of}
          tab={tab}
          actions={actions}
          pending={pending}
          isScrollingFast={false}
          selectMode={selectMode}
          faceSize={96}
          isSelected={isSelected}
          handleClick={handleClick}
          handleShowClick={handleShowClick}
        />
      </MantineProvider>
    );
  });
}

const buttonLabelled = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

function menuItem(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll<HTMLButtonElement>("[role=menuitem]")).find(
    item => item.textContent === text
  );
}

const menuItems = () => Array.from(container.querySelectorAll("[role=menuitem]")).map(item => item.textContent);

async function click(element: HTMLElement | null | undefined) {
  if (!element) throw new Error("nothing to click");
  await act(async () => element.click());
}

async function openMenu(groupName = "Anna") {
  await click(buttonLabelled(`Face actions (${groupName})`));
}

describe("issue 599 - per-face actions", () => {
  it("confirms an inferred face as its group's person in one click", async () => {
    await renderFace();

    await click(buttonLabelled("Yes, this is Anna"));

    expect(actions.confirm).toHaveBeenCalledWith(FACE, "Anna");
  });

  it("offers the wrong match, Label as…, Show photo and Delete in the face's menu", async () => {
    await renderFace();
    await openMenu();

    expect(menuItems()).toEqual(["Not Anna", "Say who this is…", "Show photo", "Delete face"]);

    await click(menuItem("Not Anna"));
    expect(actions.rejectMatch).toHaveBeenCalledWith(FACE);
  });

  it.each([
    ["Say who this is…", "labelAs"],
    ["Delete face", "remove"],
  ] as const)("%s acts on this one face", async (item, action) => {
    await renderFace();
    await openMenu();

    await click(menuItem(item));

    expect(actions[action]).toHaveBeenCalledWith(FACE);
  });

  it("opens the photo from the menu", async () => {
    await renderFace();
    await openMenu();

    await click(menuItem("Show photo"));

    expect(handleShowClick).toHaveBeenCalledWith(expect.anything(), FACE);
  });

  it("has no Confirm for a cluster, and moves its face to Unknown - Other instead of naming anyone", async () => {
    await renderFace({ of: group("Unknown 001", "CLUSTER") });

    expect(buttonLabelled("Yes, this is Unnamed person 1")).toBeNull();
    await openMenu("Unnamed person 1");
    expect(menuItems()).toEqual(['Move to "Not recognised yet"', "Say who this is…", "Show photo", "Delete face"]);
  });

  it("has neither Confirm nor a wrong match for a face already in Unknown - Other", async () => {
    await renderFace({ of: group("Unknown - Other", "Unknown - Other") });

    expect(container.querySelector("button[aria-label^='Confirm']")).toBeNull();
    await openMenu("Not recognised yet");
    expect(menuItems()).toEqual(["Say who this is…", "Show photo", "Delete face"]);
  });

  it("names a face that is not recognised yet with one button on the face", async () => {
    await renderFace({ of: group("Unknown - Other", "Unknown - Other"), tab: "unknown" });
    await click(buttonLabelled("Say who this is…"));
    expect(actions.labelAs).toHaveBeenCalledWith(FACE);

    await renderFace();
    expect(buttonLabelled("Say who this is…")).toBeNull();
    await renderFace({ of: group("Unknown - Other", "Unknown - Other"), tab: "unknown", selectMode: true });
    expect(buttonLabelled("Say who this is…")).toBeNull();
  });

  it("has no Confirm on the Labeled tab, but can still undo a label", async () => {
    await renderFace({ tab: "labeled" });

    expect(buttonLabelled("Yes, this is Anna")).toBeNull();
    await openMenu();
    expect(menuItems()).toContain("Not Anna");
  });

  it("leaves only Show photo while faces are selected: the toolbar acts on the selection", async () => {
    await renderFace({ selectMode: true });

    expect(buttonLabelled("Yes, this is Anna")).toBeNull();
    await openMenu();
    expect(menuItems()).toEqual(["Show photo"]);
  });

  it("disables the buttons of a face an action was already sent for, without dropping focus", async () => {
    await renderFace({ pending: true });
    const confirm = buttonLabelled("Yes, this is Anna");

    // aria-disabled, not disabled: a disabled button would lose keyboard focus to the page
    expect(confirm?.getAttribute("aria-disabled")).toBe("true");
    expect(confirm?.disabled).toBe(false);
    await click(confirm);
    await openMenu();

    expect(actions.confirm).not.toHaveBeenCalled();
    expect(menuItems()).toEqual([]);
  });

  it("makes the face itself a button that selects it", async () => {
    await renderFace();
    const face = buttonLabelled("Face in Anna");

    await click(face);

    expect(face?.getAttribute("aria-pressed")).toBe("false");
    expect(handleClick).toHaveBeenCalledWith(expect.anything(), FACE);
  });

  it("opens the menu on a right click or a long press", async () => {
    await renderFace();
    const face = buttonLabelled("Face in Anna");
    if (!face) throw new Error("no face button");
    const contextMenu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });

    await act(async () => face.dispatchEvent(contextMenu));

    expect(contextMenu.defaultPrevented).toBe(true);
    expect(menuItems()).toContain("Delete face");
  });
});

/**
 * https://github.com/LibrePhotos/librephotos/issues/2228
 *
 *   Selecting faces (the core of labelling people) worked with a mouse only.
 *
 * The face is a native button, so the browser turns Enter and Space into a click on it, carrying
 * the Shift key along: Shift+Enter extends the selection like Shift+click. jsdom has no such
 * activation, so these tests send the click the browser would.
 */
describe("issue 2228 - selecting faces from the keyboard", () => {
  /** The click a browser fires for Enter or Space on a button: no pointer, so detail is 0. */
  const keyboardClick = (shiftKey: boolean) =>
    new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0, shiftKey });

  function faceButton() {
    const face = buttonLabelled("Face in Anna");
    if (!face) throw new Error("no face button");
    return face;
  }

  it("is a native button in the tab order, which Enter and Space activate", async () => {
    await renderFace();
    const face = faceButton();

    expect(face.tagName).toBe("BUTTON");
    expect(face.type).toBe("button");
    expect(face.tabIndex).toBe(0);
    expect(face.disabled).toBe(false);
  });

  it.each([
    ["Enter or Space", false],
    ["Shift+Enter", true],
  ])("passes the Shift key of %s on, so it toggles or extends the selection", async (_keys, shiftKey) => {
    await renderFace();

    await act(async () => faceButton().dispatchEvent(keyboardClick(shiftKey)));

    expect(handleClick).toHaveBeenCalledTimes(1);
    expect(handleClick.mock.calls[0]?.[0].shiftKey).toBe(shiftKey);
    expect(handleClick.mock.calls[0]?.[1]).toBe(FACE);
  });

  it.each([true, false])("tells assistive technology whether the face is selected (%s)", async isSelected => {
    await renderFace({ isSelected });

    expect(faceButton().getAttribute("aria-pressed")).toBe(String(isSelected));
  });

  it("still selects while faces are selected: the face stays a button in select mode", async () => {
    await renderFace({ selectMode: true, isSelected: true });

    await act(async () => faceButton().dispatchEvent(keyboardClick(false)));

    expect(handleClick).toHaveBeenCalledWith(expect.anything(), FACE);
  });
});
