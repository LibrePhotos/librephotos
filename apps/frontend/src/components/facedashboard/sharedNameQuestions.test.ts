import { describe, expect, it } from "vitest";
import { afterFirst, asking, NO_QUESTIONS, withExisting } from "./sharedNameQuestions";
import { sharedGroup } from "./sharedNames.test-utils";

const ANNA = { id: 7, name: "Anna" };
const gerda = sharedGroup(1, "Gerda", 2);
const otto = sharedGroup(2, "Otto", 2);

describe("the questions about shared names", () => {
  it("asks one after the other and closes after the last", () => {
    const both = asking(asking(NO_QUESTIONS, { group: gerda, faceIds: [1], existing: null }), {
      group: otto,
      faceIds: [2],
      existing: null,
    });
    const second = afterFirst(both);

    expect(second.queue.map(({ group }) => group.name)).toEqual(["Otto"]);
    expect(second.opened).toBe(true);
    expect(afterFirst(second).opened).toBe(false);
  });

  it("adds faces to the open question about the same name instead of asking twice", () => {
    const state = asking(asking(NO_QUESTIONS, { group: gerda, faceIds: [1, 2], existing: ANNA }), {
      group: gerda,
      faceIds: [2, 3],
      existing: ANNA,
    });

    expect(state.queue.map(({ faceIds }) => faceIds)).toEqual([[1, 2, 3]]);
  });

  it("does not bring back an answered question that is still fading out", () => {
    const closed = afterFirst(asking(NO_QUESTIONS, { group: gerda, faceIds: [1], existing: null }));
    const state = asking(closed, { group: gerda, faceIds: [2], existing: null });

    expect(state.queue.map(({ faceIds }) => faceIds)).toEqual([[2]]);
  });

  it("changes only the question on screen when someone else is chosen", () => {
    const state = asking(asking(NO_QUESTIONS, { group: gerda, faceIds: [1], existing: ANNA }), {
      group: otto,
      faceIds: [2],
      existing: ANNA,
    });

    expect(withExisting(state, null).queue.map(({ existing }) => existing)).toEqual([null, ANNA]);
  });
});
