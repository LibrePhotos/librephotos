import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompletePersonFace, PersonFace } from "../../../api_client/faces/types";
import { defined } from "../../../util/defined.test-utils";
import type { FaceActionHandlers } from "../faceActionRules";
import type { FaceGroupPage } from "./useFaceDataFetching";
import { useFaceLightbox } from "./useFaceLightbox";

const face = (id: number): PersonFace => ({ id, face_url: `/f/${id}.jpg`, photo: `p${id}`, person: 1 });
const ANNA: CompletePersonFace = { id: 1, name: "Anna", kind: "USER", face_count: 2, faces: [face(11), face(12)] };
const CLUSTER: CompletePersonFace = {
  id: 2,
  name: "Unknown 007",
  kind: "CLUSTER",
  face_count: 2,
  faces: [face(21), { id: 22, isTemp: true, person: 2 }],
};

const actions: FaceActionHandlers = {
  confirm: vi.fn<FaceActionHandlers["confirm"]>(),
  rejectMatch: vi.fn<FaceActionHandlers["rejectMatch"]>(),
  labelAs: vi.fn<FaceActionHandlers["labelAs"]>(),
  remove: vi.fn<FaceActionHandlers["remove"]>(),
  restore: vi.fn<FaceActionHandlers["restore"]>(),
};

let root: Root;
let requestPages: ReturnType<typeof vi.fn<(pages: FaceGroupPage[]) => void>>;
let lightbox: ReturnType<typeof useFaceLightbox> | undefined;
let groups: readonly CompletePersonFace[] = [ANNA];
let pendingFaceIds: ReadonlySet<number> = new Set();

function Host() {
  lightbox = useFaceLightbox({
    tab: "inferred",
    method: "clustering",
    scope: "inferred",
    groups,
    pendingFaceIds,
    actions,
    requestPages,
    focusFace: () => {},
  });
  return null;
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(async () => {
  vi.clearAllMocks();
  groups = [ANNA];
  pendingFaceIds = new Set();
  requestPages = vi.fn<(pages: FaceGroupPage[]) => void>();
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Host />));
});

afterEach(async () => {
  await act(async () => root.unmount());
});

function shownItem() {
  return defined(defined(lightbox).items.find(candidate => candidate.id === defined(lightbox).shownId));
}

async function answer(kind: "confirm" | "reject" | "name") {
  await act(async () => defined(lightbox).onAnswer(shownItem(), kind));
}

async function rerender(nextGroups: readonly CompletePersonFace[], pending: ReadonlySet<number>) {
  groups = nextGroups;
  pendingFaceIds = pending;
  await act(async () => root.render(<Host />));
}

describe("the photo viewer of the Faces page (#3265)", () => {
  it("stops asking for the pages around its photo when it closes", async () => {
    await act(async () => defined(lightbox).show(11));
    await act(async () => defined(lightbox).close());

    expect(defined(lightbox).shownId).toBeNull();
    expect(requestPages).toHaveBeenLastCalledWith([]);
  });

  it("stops asking for them after the last answer closes it too", async () => {
    await act(async () => defined(lightbox).show(12));
    await answer("confirm");

    expect(actions.confirm).toHaveBeenCalledWith(face(12), "Anna");
    expect(defined(lightbox).shownId).toBe("face:11");
    await rerender([ANNA], new Set([12]));
    await answer("confirm");

    expect(defined(lightbox).shownId).toBeNull();
    expect(requestPages).toHaveBeenLastCalledWith([]);
  });
});

describe("answering in the photo viewer of the Faces page", () => {
  it("moves on to the next face of the group instead of closing", async () => {
    await act(async () => defined(lightbox).show(11));
    await answer("confirm");

    expect(actions.confirm).toHaveBeenCalledWith(face(11), "Anna");
    expect(defined(lightbox).shownId).toBe("face:12");
    expect(requestPages).not.toHaveBeenCalledWith([]);
  });

  it("goes on into the next group after a group's last face, past faces not loaded and pending", async () => {
    await rerender([ANNA, CLUSTER], new Set([12]));
    await act(async () => defined(lightbox).show(11));
    await answer("reject");

    expect(actions.rejectMatch).toHaveBeenCalledWith(face(11));
    expect(defined(lightbox).shownId).toBe("face:21");
  });

  it("can answer the next face at once, and tells which group and place it is", async () => {
    await act(async () => defined(lightbox).show(11));
    await answer("confirm");
    const extras = defined(defined(lightbox).extrasOf(shownItem(), null));

    expect(extras.group).toEqual({ name: "Anna", current: 2, total: 2 });
    await answer("confirm");
    expect(actions.confirm).toHaveBeenLastCalledWith(face(12), "Anna");
  });

  it("names an unnamed group the way the grid does", async () => {
    await rerender([CLUSTER], new Set());
    await act(async () => defined(lightbox).show(21));

    expect(defined(defined(lightbox).extrasOf(shownItem(), null)).group?.name).toBe("Unnamed person 7");
  });

  it("answers only the face it shows", async () => {
    await act(async () => defined(lightbox).show(11));
    const other = defined(defined(lightbox).items.find(item => item.id === "face:12"));
    await act(async () => defined(lightbox).onAnswer(other, "confirm"));

    expect(actions.confirm).not.toHaveBeenCalled();
    expect(defined(lightbox).shownId).toBe("face:11");
  });

  it("closes for Say who this is, which opens the naming dialog", async () => {
    await act(async () => defined(lightbox).show(11));
    await answer("name");

    expect(actions.labelAs).toHaveBeenCalledWith(face(11));
    expect(defined(lightbox).shownId).toBeNull();
  });

  it("closes when no other face is left to answer", async () => {
    await rerender([ANNA], new Set([12]));
    await act(async () => defined(lightbox).show(11));
    await answer("confirm");

    expect(defined(lightbox).shownId).toBeNull();
    expect(requestPages).toHaveBeenLastCalledWith([]);
  });
});
