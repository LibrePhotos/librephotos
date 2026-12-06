/**
 * https://github.com/LibrePhotos/librephotos/issues/599
 *
 *   "confirm", "wrong match" and "delete face" buttons per face in the "inferred" view.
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
let onKey: ReturnType<typeof vi.fn<Props["onKey"]>>;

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
  onKey = vi.fn<Props["onKey"]>();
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
          onKey={onKey}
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

async function reveal() {
  const face = container.querySelector<HTMLElement>("[data-face-id]");
  if (!face) throw new Error("no face button");
  await act(async () => face.focus());
}

describe("issue 599 and #3265 - the answers on a face", () => {
  it("shows its buttons only while the face is pointed at or has the focus", async () => {
    await renderFace();
    expect(buttonLabelled("Confirm as Anna")).toBeNull();

    await reveal();

    expect(buttonLabelled("Confirm as Anna")).not.toBeNull();
    expect(buttonLabelled("Not Anna")).not.toBeNull();
    expect(buttonLabelled("Show photo")).not.toBeNull();
  });

  it("confirms an inferred face as its group's person in one click", async () => {
    await renderFace();
    await reveal();

    await click(buttonLabelled("Confirm as Anna"));

    expect(actions.confirm).toHaveBeenCalledWith(FACE, "Anna");
  });

  it("says it is not this person in one click", async () => {
    await renderFace();
    await reveal();

    await click(buttonLabelled("Not Anna"));

    expect(actions.rejectMatch).toHaveBeenCalledWith(FACE);
  });

  it("names the keys in the tooltips of the answers", async () => {
    await renderFace();
    await reveal();

    expect(buttonLabelled("Confirm as Anna")?.getAttribute("aria-keyshortcuts")).toBe("C");
    expect(buttonLabelled("Not Anna")?.getAttribute("aria-keyshortcuts")).toBe("X");
    expect(buttonLabelled("Show photo")?.getAttribute("aria-keyshortcuts")).toBe("P");
  });

  it("offers Say who this is…, Show photo and Delete in the face's menu", async () => {
    await renderFace();
    await reveal();
    await openMenu();

    expect(menuItems()).toEqual(["Say who this is…", "Show photo", "Delete face"]);
  });

  it.each([
    ["Say who this is…", "labelAs"],
    ["Delete face", "remove"],
  ] as const)("%s acts on this one face", async (item, action) => {
    await renderFace();
    await reveal();
    await openMenu();

    await click(menuItem(item));

    expect(actions[action]).toHaveBeenCalledWith(FACE);
  });

  it("opens the photo from the magnifier and from the menu", async () => {
    await renderFace();
    await reveal();

    await click(buttonLabelled("Show photo"));
    await openMenu();
    await click(menuItem("Show photo"));

    expect(handleShowClick).toHaveBeenCalledTimes(2);
    expect(handleShowClick).toHaveBeenCalledWith(expect.anything(), FACE);
  });

  it("has no Confirm for a cluster, and moves its face to Not recognised yet instead of naming anyone", async () => {
    await renderFace({ of: group("Unknown 001", "CLUSTER") });
    await reveal();

    expect(container.querySelector("button[aria-label^='Confirm']")).toBeNull();
    expect(container.querySelector("button[aria-label^='Move to']")?.getAttribute("aria-label")).toBe(
      'Move to "Not recognised yet"'
    );
  });

  it("has neither Confirm nor a wrong match for a face already in Unknown - Other", async () => {
    await renderFace({ of: group("Unknown - Other", "Unknown - Other") });
    await reveal();

    expect(container.querySelector("button[aria-label^='Confirm']")).toBeNull();
    expect(container.querySelector("button[aria-label^='Move to']")).toBeNull();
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
    await reveal();

    expect(buttonLabelled("Confirm as Anna")).toBeNull();
    expect(buttonLabelled("Not Anna")).not.toBeNull();
  });

  it("keeps only the magnifier while faces are selected: the toolbar acts on the selection", async () => {
    await renderFace({ selectMode: true, isSelected: true });

    expect(buttonLabelled("Show photo")).not.toBeNull();
    await reveal();
    expect(buttonLabelled("Confirm as Anna")).toBeNull();
    expect(buttonLabelled("Not Anna")).toBeNull();
    expect(buttonLabelled("Face actions (Anna)")).toBeNull();
  });

  it("disables the buttons of a face an action was already sent for, without dropping focus", async () => {
    await renderFace({ pending: true });
    await reveal();
    const confirm = buttonLabelled("Confirm as Anna");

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

  it("opens the menu on a right click", async () => {
    await renderFace();
    const face = buttonLabelled("Face in Anna");
    if (!face) throw new Error("no face button");
    const contextMenu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });

    await act(async () => face.dispatchEvent(contextMenu));

    expect(contextMenu.defaultPrevented).toBe(true);
    expect(menuItems()).toContain("Delete face");
  });

  it("hands the keys pressed on the face to the page, with the face and its group", async () => {
    await renderFace();
    const face = buttonLabelled("Face in Anna");
    if (!face) throw new Error("no face button");

    await act(async () => face.dispatchEvent(new KeyboardEvent("keydown", { key: "c", bubbles: true })));

    expect(onKey).toHaveBeenCalledWith(expect.objectContaining({ key: "c" }), FACE, ANNA);
  });
});

/**
 * https://github.com/LibrePhotos/librephotos/issues/2228
 *
 *   Selecting faces (the core of labelling people) worked with a mouse only.
 */
describe("issue 2228 - selecting faces from the keyboard", () => {
  const keyboardClick = (shiftKey: boolean) =>
    new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0, shiftKey });

  function faceButton() {
    const face = buttonLabelled("Face in Anna");
    if (!face) throw new Error("no face button");
    return face;
  }

  it("is a native button in the tab order, which Space activates", async () => {
    await renderFace();
    const face = faceButton();

    expect(face.tagName).toBe("BUTTON");
    expect(face.type).toBe("button");
    expect(face.tabIndex).toBe(0);
    expect(face.disabled).toBe(false);
  });

  it.each([
    ["Space", false],
    ["Shift+Space", true],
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
