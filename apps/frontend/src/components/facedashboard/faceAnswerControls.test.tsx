import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompletePersonFace } from "../../api_client/faces/types";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { confirmPlan } from "./confirmPlan";
import { answersFor } from "./faceActionRules";
import { FaceAnswerBar } from "./FaceAnswerBar";
import type { FaceAnswer } from "./FaceAnswerBar";
import { faceLightboxItems } from "./faceLightboxItems";
import { CONFIRM_ALL_ASK_ABOVE, GroupActions } from "./GroupActions";
import type { GroupLoad } from "./hooks/useGroupLoads";
import type { FaceCell } from "./hooks/useVirtualizedGrid";
import { SelectionToolbar } from "./SelectionToolbar";
import { sharedGroup } from "./sharedNames.test-utils";

const face = (id: number, person: number): FaceCell => ({ id, face_url: `/f/${id}.jpg`, person, photo: `p${id}` });

function group(id: number, name: string, count: number): CompletePersonFace {
  const faces = Array.from({ length: count }, (_unused, index) => face(id * 1000 + index, id));
  return { id, name, kind: "USER", face_count: count, faces };
}

const ANNA = group(1, "Anna", 5);
const PETER = group(2, "Peter", 1);
const CLUSTER: CompletePersonFace = { ...group(3, "Unknown 001", 1), kind: "CLUSTER" };

let root: Root;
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
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render(node: React.ReactNode) {
  await act(async () => root.render(<MantineProvider env="test">{node}</MantineProvider>));
}

const buttons = () => Array.from(document.body.querySelectorAll<HTMLButtonElement>("button"));
const buttonNamed = (text: string) => buttons().find(button => button.textContent === text);
const labelled = (label: string) => document.body.querySelector<HTMLElement>(`[aria-label="${label}"]`);

async function click(element: HTMLElement | null | undefined) {
  await act(async () => defined(element, "the element to click").click());
}

const noop = () => {};
const selectionActions = () => ({
  clear: vi.fn<() => void>(),
  confirm: vi.fn<() => void>(),
  reject: vi.fn<() => void>(),
  name: vi.fn<() => void>(),
  remove: vi.fn<() => void>(),
  restore: vi.fn<() => void>(),
});

describe("the selection toolbar (#3265)", () => {
  const selected = [...ANNA.faces, ...PETER.faces].map(cell => ({ face_id: cell.id, face_url: null }));

  it("puts the green Confirm first after the count, and says whose faces it confirms", async () => {
    const actions = selectionActions();
    await render(
      <SelectionToolbar
        tab="inferred"
        count={6}
        plan={confirmPlan(selected, [ANNA, PETER], "inferred")}
        docked={false}
        single={null}
        actions={actions}
      />
    );

    expect(buttons().map(button => button.textContent)).toEqual([
      "6 selected",
      "Confirm 6",
      "Not this person",
      "Say who this is…",
      "Delete",
    ]);
    expect(labelled("Confirm 6: 5 as Anna, 1 as Peter")).not.toBeNull();
    await click(buttonNamed("Confirm 6"));
    expect(actions.confirm).toHaveBeenCalledOnce();
  });

  it("says that faces without a suggested name stay selected", async () => {
    const withCluster = [...selected, { face_id: CLUSTER.faces[0]?.id ?? 0, face_url: null }];
    await render(
      <SelectionToolbar
        tab="inferred"
        count={7}
        plan={confirmPlan(withCluster, [ANNA, PETER, CLUSTER], "inferred")}
        docked={false}
        single={null}
        actions={selectionActions()}
      />
    );

    expect(buttonNamed("Confirm 6")).toBeDefined();
    expect(container.textContent).toContain(
      "1 selected face has no suggested name. It is not confirmed and stays selected."
    );
  });

  it("asks about the one face by name when only one is selected", async () => {
    const showPhoto = vi.fn<() => void>();
    await render(
      <SelectionToolbar
        tab="inferred"
        count={1}
        plan={confirmPlan(selected.slice(0, 1), [ANNA], "inferred")}
        docked
        single={{ answers: answersFor("inferred", ANNA), showPhoto }}
        actions={selectionActions()}
      />
    );

    expect(labelled("Selected faces")?.getAttribute("role")).toBe("toolbar");
    expect(buttonNamed("Confirm as Anna")).toBeDefined();
    expect(buttonNamed("Not Anna")).toBeDefined();
    await click(buttonNamed("Show photo"));
    expect(showPhoto).toHaveBeenCalledOnce();
  });

  it("offers no Confirm where nothing is a suggestion", async () => {
    await render(
      <SelectionToolbar
        tab="labeled"
        count={1}
        plan={confirmPlan(selected.slice(0, 1), [ANNA], "labeled")}
        docked={false}
        single={null}
        actions={selectionActions()}
      />
    );

    expect(buttons().some(button => button.textContent?.startsWith("Confirm"))).toBe(false);
  });
});

describe("a group's header buttons (#3265)", () => {
  async function renderGroup(
    cell: CompletePersonFace,
    onConfirmAll: () => void,
    compact = false,
    loading: GroupLoad | undefined = undefined
  ) {
    await render(
      <GroupActions
        cell={cell}
        tab="inferred"
        name={cell.name}
        compact={compact}
        selectCount={cell.faces.length}
        loading={loading}
        checked={false}
        indeterminate={false}
        checkShown={false}
        onToggleSelect={noop}
        onConfirmAll={onConfirmAll}
        onRejectAll={noop}
        onRestoreAll={noop}
      />
    );
  }

  it("names whose faces Select all and Confirm all are about, and keeps the visible words in the name", async () => {
    await renderGroup(ANNA, noop);

    expect(container.textContent).toContain("Select all 5");
    expect(labelled("Select all 5 faces of Anna")).not.toBeNull();
    expect(defined(labelled("Confirm all 5 as Anna")).textContent).toBe("Confirm all 5");
  });

  it("confirms a small group at once", async () => {
    const onConfirmAll = vi.fn<() => void>();
    await renderGroup(ANNA, onConfirmAll);

    await click(labelled("Confirm all 5 as Anna"));

    expect(onConfirmAll).toHaveBeenCalledOnce();
  });

  it("asks before confirming a big group", async () => {
    const onConfirmAll = vi.fn<() => void>();
    const count = CONFIRM_ALL_ASK_ABOVE + 1;
    await renderGroup(group(4, "Maria", count), onConfirmAll, true);

    await click(labelled(`Confirm all ${count} as Maria`));
    expect(onConfirmAll).not.toHaveBeenCalled();
    await click(buttonNamed(`Confirm all ${count}`));

    expect(onConfirmAll).toHaveBeenCalledOnce();
  });

  it("shows Confirm all busy while it loads the faces, and a second click sends nothing", async () => {
    const onConfirmAll = vi.fn<() => void>();
    await renderGroup(ANNA, onConfirmAll, false, "confirm");

    const button = defined(labelled("Confirm all 5 as Anna"));
    await click(button);

    expect(button.hasAttribute("data-loading")).toBe(true);
    expect(onConfirmAll).not.toHaveBeenCalled();
  });

  it("says it is loading the faces Select all picks", async () => {
    await renderGroup(ANNA, noop, false, "select");

    expect(container.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("Loading the faces of Anna");
    expect(container.querySelector('input[type="checkbox"]')?.getAttribute("aria-busy")).toBe("true");
  });

  it("waits with Yes and No until the card of a shared name shows a face (#632)", async () => {
    const answerButtons = () => ["Yes", "No"].map(text => defined(buttonNamed(text), text).disabled);
    const shown = sharedGroup(50, "Gerda", 2);
    await renderGroup({ ...shown, faces: shown.faces.map(cell => ({ ...cell, isTemp: true })) }, noop);
    expect(answerButtons()).toEqual([true, true]);

    await renderGroup(shown, noop);
    expect(answerButtons()).toEqual([false, false]);
  });
});

describe("the answer bar in the lightbox (#3265)", () => {
  const item = defined(faceLightboxItems([ANNA])[1]);

  async function renderBar(answerable: boolean, onAnswer: (answered: typeof item, answer: FaceAnswer) => void) {
    await render(<FaceAnswerBar item={item} tab="inferred" answerable={answerable} onAnswer={onAnswer} />);
  }

  it("answers for exactly the face it shows", async () => {
    const onAnswer = vi.fn<(answered: typeof item, answer: FaceAnswer) => void>();
    await renderBar(true, onAnswer);

    await click(buttonNamed("Confirm as Anna"));
    await click(buttonNamed("Not Anna"));

    expect(onAnswer.mock.calls).toEqual([
      [item, "confirm"],
      [item, "reject"],
    ]);
  });

  it("takes the keyboard focus that the last face's bar dropped, so it stays in the viewer", async () => {
    (document.activeElement instanceof HTMLElement ? document.activeElement : null)?.blur();
    await renderBar(true, vi.fn<(answered: typeof item, answer: FaceAnswer) => void>());

    expect(document.activeElement?.getAttribute("role")).toBe("region");
  });

  it("answers with C and X", async () => {
    const onAnswer = vi.fn<(answered: typeof item, answer: FaceAnswer) => void>();
    await renderBar(true, onAnswer);

    await act(async () =>
      document.documentElement.dispatchEvent(new KeyboardEvent("keydown", { key: "c", bubbles: true }))
    );
    await act(async () =>
      document.documentElement.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true }))
    );

    expect(onAnswer.mock.calls.map(call => call[1])).toEqual(["confirm", "reject"]);
  });

  it("asks about the face and says which of the group's faces it is", async () => {
    await renderBar(true, vi.fn<(answered: typeof item, answer: FaceAnswer) => void>());

    expect(container.textContent).toContain("Is this Anna?·2 of 5");
  });

  it("says whose suggestion a shared name is", async () => {
    const shared = defined(faceLightboxItems([sharedGroup(50, "Gerda", 2)])[0]);
    await render(<FaceAnswerBar item={shared} tab="inferred" answerable onAnswer={noop} />);

    expect(container.querySelector('[title="Named by Anna"]')?.textContent).toContain("Anna");
  });

  it("offers no answer for a face that left the list or is on its way", async () => {
    const onAnswer = vi.fn<(answered: typeof item, answer: FaceAnswer) => void>();
    await renderBar(false, onAnswer);

    expect(buttonNamed("Confirm as Anna")).toBeUndefined();
    await act(async () =>
      document.documentElement.dispatchEvent(new KeyboardEvent("keydown", { key: "c", bubbles: true }))
    );
    expect(onAnswer).not.toHaveBeenCalled();
    expect(container.textContent).toContain("This face is answered already.");
    expect(container.textContent).not.toContain("Is this Anna?");
  });
});
