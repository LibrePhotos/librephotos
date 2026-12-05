import { UNKNOWN_PERSON_NAME } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import type { CompletePersonFace } from "../../api_client/faces/types";
import i18n from "../../i18n";
import { confirmPlan } from "./confirmPlan";
import { answersFor } from "./faceActionRules";
import { answerLabels, answerQuestion } from "./faceAnswerLabels";
import { faceAfter, isArrowKey, neighbourFace } from "./faceNeighbours";
import type { FaceCell, GridRows } from "./hooks/useVirtualizedGrid";

const face = (id: number, person: number | null = null): FaceCell => ({ id, face_url: `/f/${id}.jpg`, person });

function group(id: number, name: string, kind: string, ids: number[]): CompletePersonFace {
  return { id, name, kind, face_count: ids.length, faces: ids.map(faceId => face(faceId, id)) };
}

const ANNA = group(1, "Anna", "USER", [11, 12, 13, 14, 15]);
const PETER = group(2, "Peter", "USER", [21]);
const CLUSTER = group(3, "Unknown 001", "CLUSTER", [31]);
const OTHER = group(0, UNKNOWN_PERSON_NAME, UNKNOWN_PERSON_NAME, [41]);
const selected = (...ids: number[]) => ids.map(id => ({ face_id: id, face_url: null }));

describe("confirming a selection (#3265)", () => {
  it("confirms each face as the person of its own group, in one request per person", () => {
    const plan = confirmPlan(selected(11, 12, 21, 13), [ANNA, PETER], "inferred");

    expect(plan.people).toEqual([
      { name: "Anna", faceIds: [11, 12, 13] },
      { name: "Peter", faceIds: [21] },
    ]);
    expect(plan.confirmable).toBe(4);
    expect(plan.withoutName).toBe(0);
  });

  it("confirms no face that has no suggested name, and counts them", () => {
    const plan = confirmPlan(selected(11, 31, 41), [ANNA, CLUSTER, OTHER], "inferred");

    expect(plan.people).toEqual([{ name: "Anna", faceIds: [11] }]);
    expect(plan.withoutName).toBe(2);
  });

  it("finds a selected face whose page left the list by the group it was selected in", () => {
    const plan = confirmPlan([{ face_id: 99, face_url: null, group_id: 2 }], [ANNA, PETER], "inferred");

    expect(plan.people).toEqual([{ name: "Peter", faceIds: [99] }]);
  });

  it("confirms nothing outside the suggestions", () => {
    expect(confirmPlan(selected(11), [ANNA], "labeled").confirmable).toBe(0);
    expect(confirmPlan(selected(11), [ANNA], "deleted").confirmable).toBe(0);
  });
});

describe("the answers of one face (#3265)", () => {
  const labels = (tab: Parameters<typeof answersFor>[0], of: CompletePersonFace) =>
    answerLabels(i18n.t, answersFor(tab, of));

  it("asks about the suggested person by name", async () => {
    await i18n.changeLanguage("en");
    expect(labels("inferred", ANNA)).toEqual({ confirm: "Confirm as Anna", reject: "Not Anna", restore: null });
  });

  it("only takes a name back on the Labeled tab", () => {
    expect(labels("labeled", ANNA)).toEqual({ confirm: null, reject: "Not Anna", restore: null });
  });

  it("moves a cluster's face to Not recognised yet, and offers nothing to say against no one", () => {
    expect(labels("inferred", CLUSTER).reject).toBe('Move to "Not recognised yet"');
    expect(labels("inferred", OTHER)).toEqual({ confirm: null, reject: null, restore: null });
  });

  it("only restores on the Deleted tab", () => {
    expect(labels("deleted", ANNA)).toEqual({ confirm: null, reject: null, restore: "Restore face" });
  });
});

describe("the question over the answer buttons in the photo viewer", () => {
  it("asks whether a suggestion is the person", async () => {
    await i18n.changeLanguage("en");
    expect(answerQuestion(i18n.t, "inferred", ANNA)).toBe("Is this Anna?");
  });

  it("asks again about a named face, and who it is for a face without a name", () => {
    expect(answerQuestion(i18n.t, "labeled", ANNA)).toBe("Is this really Anna?");
    expect(answerQuestion(i18n.t, "inferred", CLUSTER)).toBe("Who is this?");
    expect(answerQuestion(i18n.t, "unknown", OTHER)).toBe("Who is this?");
  });

  it("offers a deleted face back to its person", () => {
    expect(answerQuestion(i18n.t, "deleted", ANNA)).toBe("Give this face back to Anna?");
    expect(answerQuestion(i18n.t, "deleted", OTHER)).toBe("Restore this face?");
  });
});

describe("moving between faces with the arrow keys (#3265)", () => {
  const OPEN: GridRows = [[ANNA], [face(1), face(2), face(3)], [face(4), face(5)]];

  it("knows the arrow keys", () => {
    expect(isArrowKey("ArrowDown")).toBe(true);
    expect(isArrowKey("c")).toBe(false);
  });

  it("goes along a row and on into the next one", () => {
    expect(neighbourFace(OPEN, 2, "ArrowRight")?.id).toBe(3);
    expect(neighbourFace(OPEN, 3, "ArrowRight")?.id).toBe(4);
    expect(neighbourFace(OPEN, 4, "ArrowLeft")?.id).toBe(3);
    expect(neighbourFace(OPEN, 5, "ArrowRight")).toBeUndefined();
  });

  it("goes up and down to the face in the same column, or the nearest one", () => {
    expect(neighbourFace(OPEN, 2, "ArrowDown")?.id).toBe(5);
    expect(neighbourFace(OPEN, 3, "ArrowDown")?.id).toBe(5);
    expect(neighbourFace(OPEN, 4, "ArrowUp")?.id).toBe(1);
    expect(neighbourFace(OPEN, 1, "ArrowUp")).toBeUndefined();
  });

  it("walks a row of tiles as one line of faces, from one group into the next", () => {
    const tiles: GridRows = [
      [ANNA, face(1), face(2), face(3), PETER, face(6)],
      [PETER, face(7), face(8), face(9), face(10)],
    ];

    expect(neighbourFace(tiles, 3, "ArrowRight")?.id).toBe(6);
    expect(neighbourFace(tiles, 6, "ArrowLeft")?.id).toBe(3);
    expect(neighbourFace(tiles, 3, "ArrowDown")?.id).toBe(9);
    expect(neighbourFace(tiles, 6, "ArrowDown")?.id).toBe(10);
    expect(neighbourFace(tiles, 8, "ArrowUp")?.id).toBe(2);
  });

  it("skips the placeholders of pages not loaded yet", () => {
    const rows: GridRows = [[face(1), { id: 2, isTemp: true }, face(3)]];

    expect(neighbourFace(rows, 1, "ArrowRight")?.id).toBe(3);
  });
});

describe("the face that gets the focus after an answer (#3265)", () => {
  const groups = [{ faces: [face(1), face(2), face(3)] }, { faces: [face(4), { id: 5, isTemp: true }] }];

  it("is the next face that is not answered", () => {
    expect(faceAfter(groups, new Set([2]), 2)?.id).toBe(3);
    expect(faceAfter(groups, new Set([2, 3]), 2)?.id).toBe(4);
  });

  it("is the one before at the end of the list", () => {
    expect(faceAfter([{ faces: [face(1), face(2)] }], new Set([2]), 2)?.id).toBe(1);
  });

  it("is none when the next face is not loaded yet, or the face is gone", () => {
    expect(faceAfter(groups, new Set([4]), 4)).toBeUndefined();
    expect(faceAfter(groups, new Set([9]), 9)).toBeUndefined();
  });
});
