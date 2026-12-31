import {
  answersFor,
  faceListParams,
  faceTabCounts,
  groupListParams,
  groupsShown,
  isFaceTab,
  isNameless,
  sharedNameFaceParams,
  type FaceGroup,
} from "./faceTabs";
import { swipeAnswer, SWIPE_DISTANCE, withNewFaces } from "./reviewAnswers";

const ALICE: FaceGroup = { id: 3, name: "Alice", kind: "USER", face_count: 2 };
const CLUSTER: FaceGroup = { id: 9, name: "Unknown 001", kind: "CLUSTER", face_count: 4 };
const OTHER: FaceGroup = { id: 0, name: "Unknown - Other", kind: "Unknown - Other", face_count: 5 };
const EMPTY: FaceGroup = { id: 4, name: "Bob", kind: "USER", face_count: 0 };

describe("face tabs", () => {
  it("knows its tabs", () => {
    expect(isFaceTab("labeled")).toBe(true);
    expect(isFaceTab("named")).toBe(false);
    expect(isFaceTab(undefined)).toBe(false);
  });

  it("lists the people of each tab, with Unknown - Other only among the deleted faces", () => {
    expect(groupsShown("inferred", [ALICE, OTHER, EMPTY])).toEqual([ALICE]);
    expect(groupsShown("labeled", [ALICE, OTHER])).toEqual([ALICE]);
    expect(groupsShown("deleted", [ALICE, OTHER, EMPTY])).toEqual([ALICE, OTHER]);
  });

  it("counts every tab's faces, the unknown ones from the suggestions' Unknown - Other group", () => {
    expect(faceTabCounts({ inferred: [ALICE, CLUSTER, OTHER], labeled: [ALICE, EMPTY], deleted: [OTHER] })).toEqual({
      inferred: 6,
      unknown: 5,
      labeled: 2,
      deleted: 5,
    });
    expect(faceTabCounts({ labeled: [ALICE] })).toEqual({ labeled: 2 });
  });

  it("names only the people the user named", () => {
    expect(isNameless(ALICE)).toBe(false);
    expect(isNameless(CLUSTER)).toBe(true);
    expect(isNameless(OTHER)).toBe(true);
  });

  it("asks the server for each tab's faces the way the web dashboard does", () => {
    expect(groupListParams("unknown")).toBeNull();
    expect(groupListParams("deleted")).toEqual({ deleted: true });
    expect(faceListParams("inferred", 3)).toEqual({
      person: 3,
      inferred: true,
      analysisMethod: "clustering",
      minConfidence: 0.7,
      sharedNames: true,
    });
    expect(faceListParams("unknown", 3)).toMatchObject({ person: 0, inferred: true, sharedNames: true });
    expect(groupListParams("inferred")).toMatchObject({ inferred: true, sharedNames: true });
    expect(sharedNameFaceParams(12)).toEqual({
      suggestedName: 12,
      inferred: true,
      orderBy: "newest",
      analysisMethod: "clustering",
      minConfidence: 0.7,
    });
    expect(faceListParams("labeled", 3)).toEqual({ person: 3, inferred: false });
    expect(faceListParams("deleted", 0)).toEqual({ person: 0, deleted: true });
  });

  it("confirms only a named person's suggestions and restores only deleted faces", () => {
    expect(answersFor("inferred", ALICE)).toMatchObject({ confirmAs: "Alice", reject: "person", naming: true });
    expect(answersFor("inferred", CLUSTER)).toMatchObject({ confirmAs: null, reject: "cluster" });
    expect(answersFor("labeled", ALICE)).toMatchObject({ confirmAs: null, reject: "person", remove: true });
    expect(answersFor("unknown", null)).toMatchObject({ confirmAs: null, reject: null, naming: true, remove: true });
    expect(answersFor("deleted", ALICE)).toEqual({ confirmAs: null, reject: null, naming: false, remove: false, restore: true });
  });
});

describe("the review's swipes", () => {
  it("confirms to the right and rejects to the left, or skips when there is no such answer", () => {
    const suggested = answersFor("inferred", ALICE);
    expect(swipeAnswer(SWIPE_DISTANCE, suggested)).toBe("confirm");
    expect(swipeAnswer(-SWIPE_DISTANCE, suggested)).toBe("reject");
    expect(swipeAnswer(SWIPE_DISTANCE - 1, suggested)).toBeNull();
    expect(swipeAnswer(SWIPE_DISTANCE, answersFor("unknown", null))).toBe("skip");
    expect(swipeAnswer(-SWIPE_DISTANCE, answersFor("unknown", null))).toBe("skip");
    expect(swipeAnswer(SWIPE_DISTANCE, answersFor("deleted", ALICE))).toBe("restore");
  });

  it("keeps the faces already in the queue and adds the new ones at the end", () => {
    const queue = withNewFaces([], [{ id: 1 }, { id: 2 }], ALICE);
    expect(withNewFaces(queue, [{ id: 2 }], ALICE)).toBe(queue);
    expect(withNewFaces(queue, [{ id: 2 }, { id: 3 }], ALICE).map((queued) => queued.face.id)).toEqual([1, 2, 3]);
  });

  it("keeps each queued face with the person it was fetched for", () => {
    const queue = withNewFaces(withNewFaces([], [{ id: 1 }], ALICE), [{ id: 2 }], EMPTY);
    expect(queue.map((queued) => queued.group?.name)).toEqual(["Alice", "Bob"]);
  });
});
