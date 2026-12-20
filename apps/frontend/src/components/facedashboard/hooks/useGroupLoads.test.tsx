import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompletePersonFace, PersonFace } from "../../../api_client/faces/types";
import i18n from "../../../i18n";
import { defined } from "../../../util/defined.test-utils";
import { HeaderComponent } from "../HeaderComponent";
import type { FaceGroupPage } from "./useFaceDataFetching";
import { useFaceSelection } from "./useFaceSelection";
import { useGroupLoads } from "./useGroupLoads";
import type { GroupLoads } from "./useGroupLoads";
import type { SharedNameAnswers } from "./useSharedNames";
import type { FaceSelection, GridCell } from "./useVirtualizedGrid";

const stubs = vi.hoisted(() => ({
  noopMutation: { mutate: () => {}, mutateAsync: async () => {}, isPending: false },
  confirmAllFailed: vi.fn<(name: string) => void>(),
  selectAllFailed: vi.fn<(name: string) => void>(),
}));

vi.mock("@tanstack/react-router", () => ({
  getRouteApi: () => ({ useSearch: () => ({ tab: "inferred" }) }),
}));
vi.mock("../../../api_client/albums/hooks", () => ({
  useDeletePersonAlbumMutation: () => stubs.noopMutation,
  useFetchPeopleAlbumsQuery: () => ({ data: [] }),
  useRenamePersonAlbumMutation: () => stubs.noopMutation,
}));
vi.mock("../../../api_client/faces/hooks", () => ({
  useRestoreFacesMutation: () => stubs.noopMutation,
}));
vi.mock("../../../service/notifications", () => ({
  notification: { confirmAllFailed: stubs.confirmAllFailed, selectAllFailed: stubs.selectAllFailed },
}));

type FacesOf = (page: Omit<FaceGroupPage, "page">, faceCount: number) => Promise<PersonFace[]>;

const loaded = (id: number): PersonFace => ({ id, face_url: `/f/${id}.jpg`, photo: `p${id}`, person: 1 });
const placeholder = (index: number): PersonFace => ({ id: index, face_url: null, photo: "", person: 1, isTemp: true });

const ANNA: CompletePersonFace = {
  id: 1,
  name: "Anna",
  kind: "USER",
  face_count: 3,
  faces: [loaded(101), placeholder(1), placeholder(2)],
};

let root: Root;
let container: HTMLDivElement;
let facesOf: ReturnType<typeof vi.fn<FacesOf>>;
let confirmFaces: ReturnType<typeof vi.fn<(faceIds: readonly number[], personName: string) => void>>;
let sent: number[];
let selected: readonly FaceSelection[];
let loads: GroupLoads | undefined;
let selection: ReturnType<typeof useFaceSelection> | undefined;

const sharedNames = {
  accept: vi.fn<SharedNameAnswers["accept"]>(),
  reject: vi.fn<SharedNameAnswers["reject"]>(),
  rename: vi.fn<SharedNameAnswers["rename"]>(),
};

const groupAnswered = vi.fn<(groupId: number) => void>();

const noRange = (): GridCell[] => [];

function Host({ pending, scope }: Readonly<{ pending: ReadonlySet<number>; scope: string }>) {
  const faceSelection = useFaceSelection(noRange, scope);
  const groupLoads = useGroupLoads({
    tab: "inferred",
    method: "clustering",
    scope,
    faceActions: {
      pendingFaceIds: pending,
      sendMark: () => sent.length,
      sentSince: mark => sent.slice(mark),
    },
    facesOf,
    selectionVersion: faceSelection.selectionVersion,
    addToSelection: faceSelection.addToSelection,
    confirmFaces,
    sharedNames,
    groupAnswered,
  });
  selected = faceSelection.selectedFaces;
  selection = faceSelection;
  loads = groupLoads;
  return (
    <HeaderComponent
      cell={ANNA}
      style={{}}
      selectedFaces={faceSelection.selectedFaces}
      setSelectedFaces={faceSelection.setSelectedFaces}
      onToggleCollapse={() => {}}
      coverUrl={undefined}
      takeFocus={false}
      onFocused={() => {}}
      groupLoads={groupLoads}
    />
  );
}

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
  facesOf = vi.fn<FacesOf>();
  confirmFaces = vi.fn<(faceIds: readonly number[], personName: string) => void>();
  stubs.confirmAllFailed.mockReset();
  stubs.selectAllFailed.mockReset();
  sent = [];
  selected = [];
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render(pending: ReadonlySet<number> = new Set(), scope = "inferred") {
  await act(async () =>
    root.render(
      <MantineProvider>
        <Host pending={pending} scope={scope} />
      </MantineProvider>
    )
  );
}

function answerLater() {
  let answer: (faces: PersonFace[]) => void = () => {};
  let fail: (error: Error) => void = () => {};
  facesOf.mockImplementationOnce(
    () =>
      new Promise((resolve, reject) => {
        answer = resolve;
        fail = reject;
      })
  );
  return {
    answer: (faces: PersonFace[]) => act(async () => answer(faces)),
    fail: () => act(async () => fail(new Error("offline"))),
  };
}

const checkbox = () => defined(container.querySelector<HTMLInputElement>('input[type="checkbox"]'));
const ALL = [loaded(101), loaded(102), loaded(103)];

describe("Select all on a group whose faces are not all loaded (#3265)", () => {
  it("names every face of the group and selects every one of them once they are loaded", async () => {
    const later = answerLater();
    await render();

    expect(checkbox().getAttribute("aria-label")).toBe("Select all 3 faces of Anna");
    await act(async () => checkbox().click());

    expect(facesOf).toHaveBeenCalledWith({ person: 1, inferred: true, method: "clustering", deleted: false }, 3);
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(selected).toEqual([]);

    await later.answer(ALL);

    expect(selected.map(face => face.face_id)).toEqual([101, 102, 103]);
    expect(checkbox().checked).toBe(true);
    expect(container.querySelector('[role="status"]')).toBeNull();

    await act(async () => checkbox().click());
    expect(selected).toEqual([]);
  });

  it("leaves out the faces answered before the faces arrived", async () => {
    const later = answerLater();
    await render(new Set([101]));

    await act(async () => checkbox().click());
    sent.push(102);
    await later.answer(ALL);

    expect(selected.map(face => face.face_id)).toEqual([103]);
  });

  it.each([
    ["picks another face", () => defined(selection).setSelectedFaces([{ face_id: 999, face_url: null }]), [999]],
    ["clears the selection", () => defined(selection).clearSelection(), []],
  ])("adds nothing when the user %s before the faces arrive", async (_what, change, expected) => {
    const later = answerLater();
    await render();

    await act(async () => checkbox().click());
    await act(async () => change());
    await later.answer(ALL);

    expect(selected.map(face => face.face_id)).toEqual(expected);
  });

  it("stops loading on a second click of the check box, and selects nothing", async () => {
    const later = answerLater();
    await render();

    await act(async () => checkbox().click());
    await act(async () => checkbox().click());
    expect(container.querySelector('[role="status"]')).toBeNull();
    await later.answer(ALL);

    expect(facesOf).toHaveBeenCalledOnce();
    expect(selected).toEqual([]);
  });

  it("selects nothing and says so when the faces do not load", async () => {
    const later = answerLater();
    await render();

    await act(async () => checkbox().click());
    await later.fail();

    expect(selected).toEqual([]);
    expect(stubs.selectAllFailed).toHaveBeenCalledWith("Anna");
  });
});

describe("Confirm all on a group whose faces are not all loaded (#3265)", () => {
  it("sends once, however often it is asked while the faces load", async () => {
    const later = answerLater();
    await render();

    await act(async () => {
      defined(loads).confirmAll(ANNA);
      defined(loads).confirmAll(ANNA);
    });
    expect(defined(loads).loadOf(ANNA.id)).toBe("confirm");
    await later.answer(ALL);

    expect(facesOf).toHaveBeenCalledOnce();
    expect(confirmFaces.mock.calls).toEqual([[[101, 102, 103], "Anna"]]);
    expect(defined(loads).loadOf(ANNA.id)).toBeUndefined();
  });

  it("keeps the same person on another tab apart", async () => {
    answerLater();
    await render();
    await act(async () => defined(loads).confirmAll(ANNA));

    answerLater();
    await render(new Set(), "labeled");
    expect(defined(loads).loadOf(ANNA.id)).toBeUndefined();
    await act(async () => defined(loads).confirmAll(ANNA));

    expect(facesOf).toHaveBeenCalledTimes(2);
    expect(defined(loads).loadOf(ANNA.id)).toBe("confirm");
  });

  it("leaves out the faces that are pending or were answered after the click", async () => {
    const later = answerLater();
    await render(new Set([101]));

    await act(async () => defined(loads).confirmAll(ANNA));
    sent.push(103);
    await later.answer(ALL);

    expect(confirmFaces).toHaveBeenCalledWith([102], "Anna");
  });

  it("confirms nothing and says so when the faces do not load", async () => {
    const later = answerLater();
    await render();

    await act(async () => defined(loads).confirmAll(ANNA));
    await later.fail();

    expect(confirmFaces).not.toHaveBeenCalled();
    expect(stubs.confirmAllFailed).toHaveBeenCalledWith("Anna");
  });
});
