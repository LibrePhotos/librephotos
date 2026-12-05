import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompletePersonFace } from "../../../api_client/faces/types";
import { defined } from "../../../util/defined.test-utils";
import type { FaceActionHandlers } from "../faceActionRules";
import type { FacesTab } from "../facesTab";
import { useFaceKeys } from "./useFaceKeys";
import type { FaceCell, FaceSelection } from "./useVirtualizedGrid";

const face = (id: number): FaceCell => ({ id, face_url: `/f/${id}.jpg`, person: 1 });
const FACES = [face(1), face(2), face(3)];
const ANNA: CompletePersonFace = { id: 1, name: "Anna", kind: "USER", face_count: 3, faces: FACES };

let root: Root;
let container: HTMLDivElement;
let spies: ReturnType<typeof makeSpies>;

function makeSpies() {
  return {
    confirm: vi.fn<FaceActionHandlers["confirm"]>(),
    rejectMatch: vi.fn<FaceActionHandlers["rejectMatch"]>(),
    labelAs: vi.fn<FaceActionHandlers["labelAs"]>(),
    remove: vi.fn<FaceActionHandlers["remove"]>(),
    restore: vi.fn<FaceActionHandlers["restore"]>(),
    confirmSelection: vi.fn<() => void>(),
    rejectSelection: vi.fn<() => void>(),
    showFace: vi.fn<(shown: FaceCell) => void>(),
    focusFace: vi.fn<(faceId: number) => void>(),
    answered: vi.fn<(answeredFace: FaceCell) => void>(),
  };
}

type FacesProps = Readonly<{ tab: FacesTab; selectedFaces: FaceSelection[]; pendingFaceIds: ReadonlySet<number> }>;

function Faces({ tab, selectedFaces, pendingFaceIds }: FacesProps) {
  const onKey = useFaceKeys({ tab, rows: [FACES], selectedFaces, pendingFaceIds, actions: spies, ...spies });
  return (
    <>
      {FACES.map(cell => (
        <div key={cell.id} onKeyDown={event => onKey(event, cell, ANNA)}>
          <button type="button" data-face-id={cell.id}>
            face {cell.id}
          </button>
          <button type="button">menu {cell.id}</button>
        </div>
      ))}
    </>
  );
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  spies = makeSpies();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render(
  tab: FacesTab = "inferred",
  selectedFaces: FaceSelection[] = [],
  pendingFaceIds: ReadonlySet<number> = new Set()
) {
  await act(async () => root.render(<Faces tab={tab} selectedFaces={selectedFaces} pendingFaceIds={pendingFaceIds} />));
}

const button = (text: string) =>
  defined(Array.from(container.querySelectorAll("button")).find(candidate => candidate.textContent === text));

async function press(target: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  await act(async () => target.dispatchEvent(event));
  return event;
}

describe("the keys on a face (#3265)", () => {
  it("confirms with C and says not this person with X", async () => {
    await render();

    await press(button("face 2"), "c");
    await press(button("face 2"), "X");

    expect(spies.confirm).toHaveBeenCalledWith(FACES[1], "Anna");
    expect(spies.rejectMatch).toHaveBeenCalledWith(FACES[1]);
  });

  it("answers for the whole selection when the face is part of it", async () => {
    await render("inferred", [
      { face_id: 1, face_url: null },
      { face_id: 2, face_url: null },
    ]);

    await press(button("face 2"), "c");
    await press(button("face 1"), "x");
    await press(button("face 3"), "c");

    expect(spies.confirmSelection).toHaveBeenCalledOnce();
    expect(spies.rejectSelection).toHaveBeenCalledOnce();
    expect(spies.confirm).toHaveBeenCalledWith(FACES[2], "Anna");
  });

  it("shows the photo with P anywhere on the face and with Enter on the face itself", async () => {
    await render();

    await press(button("menu 1"), "p");
    await press(button("face 2"), "Enter");
    await press(button("menu 3"), "Enter");

    expect(spies.showFace.mock.calls).toEqual([[FACES[0]], [FACES[1]]]);
  });

  it("moves between faces with the arrow keys, from the face only", async () => {
    await render();

    const event = await press(button("face 2"), "ArrowRight");
    await press(button("menu 2"), "ArrowRight");

    expect(event.defaultPrevented).toBe(true);
    expect(spies.focusFace.mock.calls).toEqual([[3]]);
  });

  it("leaves Space to the face button, which selects it, and keys with modifiers to the browser", async () => {
    await render();

    const space = await press(button("face 1"), " ");
    const copy = await press(button("face 1"), "c", { ctrlKey: true });

    expect(space.defaultPrevented).toBe(false);
    expect(copy.defaultPrevented).toBe(false);
    expect(spies.confirm).not.toHaveBeenCalled();
  });

  it("ignores a held key, so one press is one answer", async () => {
    await render();

    await press(button("face 1"), "c", { repeat: true });

    expect(spies.confirm).not.toHaveBeenCalled();
  });

  it("ignores C and X on a face whose answer the server has not taken yet, so C, C sends one answer", async () => {
    await render("inferred", [], new Set([2]));

    await press(button("face 2"), "c");
    await press(button("face 2"), "x");

    expect(spies.confirm).not.toHaveBeenCalled();
    expect(spies.rejectMatch).not.toHaveBeenCalled();
    expect(spies.answered).not.toHaveBeenCalled();
  });

  it("ignores C and X on a pending face of the selection too", async () => {
    const selection = [
      { face_id: 1, face_url: null },
      { face_id: 2, face_url: null },
    ];
    await render("inferred", selection, new Set([1]));

    await press(button("face 1"), "c");
    await press(button("face 1"), "x");
    await press(button("face 2"), "c");

    expect(spies.rejectSelection).not.toHaveBeenCalled();
    expect(spies.confirmSelection).toHaveBeenCalledOnce();
  });

  it("confirms nothing where nothing is a suggestion", async () => {
    await render("labeled");

    await press(button("face 1"), "c");
    await press(button("face 1"), "x");

    expect(spies.confirm).not.toHaveBeenCalled();
    expect(spies.rejectMatch).toHaveBeenCalledWith(FACES[0]);
  });
});
