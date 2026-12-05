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

function Host() {
  lightbox = useFaceLightbox({
    tab: "inferred",
    method: "clustering",
    scope: "inferred",
    groups: [ANNA],
    pendingFaceIds: new Set(),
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
  requestPages = vi.fn<(pages: FaceGroupPage[]) => void>();
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Host />));
});

afterEach(async () => {
  await act(async () => root.unmount());
});

describe("the photo viewer of the Faces page (#3265)", () => {
  it("stops asking for the pages around its photo when it closes", async () => {
    await act(async () => defined(lightbox).show(11));
    await act(async () => defined(lightbox).close());

    expect(defined(lightbox).shownId).toBeNull();
    expect(requestPages).toHaveBeenLastCalledWith([]);
  });

  it("stops asking for them after an answer closes it too", async () => {
    await act(async () => defined(lightbox).show(11));
    const item = defined(defined(lightbox).items.find(candidate => candidate.id === defined(lightbox).shownId));
    await act(async () => defined(lightbox).onAnswer(item, "confirm"));

    expect(actions.confirm).toHaveBeenCalledWith(face(11), "Anna");
    expect(requestPages).toHaveBeenLastCalledWith([]);
  });
});
