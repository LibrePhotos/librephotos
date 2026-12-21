import { describe, expect, it } from "vitest";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { confirmPlan } from "./confirmPlan";
import { answersFor, canRestoreAll, hasPersonMenu } from "./faceActionRules";
import { buildFaceGridRows, cardWidth, faceGridLayout } from "./faceGridRows";
import { splitBySharedName, withChosenNames } from "./sharedNameGroups";
import { sharedGroup } from "./sharedNames.test-utils";

const ANNA = { id: 7, name: "Anna" };
const SHARED = sharedGroup(50, "Anna", 2, ANNA);
const OWN: CompletePersonFace = {
  ...sharedGroup(7, "Anna", 1),
  kind: "USER",
  sharedName: undefined,
};
const select = (...ids: number[]) => ids.map(face_id => ({ face_id, face_url: null }));

describe("a shared name among the suggestions", () => {
  it("can be answered but not renamed or deleted like an own person", () => {
    expect(answersFor("inferred", SHARED)).toMatchObject({ confirmAs: "Anna", reject: "person", asksFirst: true });
    expect(hasPersonMenu("inferred", SHARED)).toBe(false);
    expect(canRestoreAll("deleted", SHARED)).toBe(false);
  });

  it("is not mixed up with an own person of the same name in a selection", () => {
    const plan = confirmPlan(select(50_000, 7000, 50_001), [SHARED, OWN], "inferred");

    expect(plan.people.map(person => [person.shared?.id, person.faceIds])).toEqual([
      [50, [50_000, 50_001]],
      [undefined, [7000]],
    ]);
  });

  it("keeps the rest of a selection apart, faces of no known group included", () => {
    const split = splitBySharedName(select(7000, 50_001, 99), [SHARED, OWN]);

    expect(split.own).toEqual([7000, 99]);
    expect(split.shared.map(({ group, faceIds }) => [group.id, faceIds])).toEqual([[50, [50_001]]]);
  });

  it("goes by the person it was answered with, and no longer asks", () => {
    const [group, own] = withChosenNames([SHARED, OWN], new Map([[50, { id: 9, name: "Oma" }]]));

    expect(group).toMatchObject({ name: "Oma", sharedName: { existing: null } });
    expect(own).toBe(OWN);
  });

  it("does not ask about the person an undone Yes left behind, only about someone else of that name", () => {
    const [left] = withChosenNames([SHARED], new Map(), new Map([[50, ANNA]]));
    const [other] = withChosenNames([SHARED], new Map(), new Map([[50, { id: 8, name: "Anna" }]]));

    expect(left).toMatchObject({ name: "Anna", sharedName: { existing: null } });
    expect(other).toBe(SHARED);
  });

  it("gets a card wide enough for its answers with a single face", () => {
    const layout = faceGridLayout(1184);
    const single = { id: 1, faces: [0] };
    const shared = { id: 2, faces: [0], sharedName: SHARED.sharedName };
    const perRow = (group: typeof single) =>
      buildFaceGridRows(
        Array.from({ length: 20 }, () => group),
        layout,
        new Set()
      )[0]?.filter(cell => typeof cell === "object").length;

    expect(perRow(shared)).toBe(
      Math.floor((layout.width + layout.groupGap) / (cardWidth(layout, 3) + layout.groupGap))
    );
    expect(perRow(single)).toBeGreaterThan(Number(perRow(shared)));
  });
});
