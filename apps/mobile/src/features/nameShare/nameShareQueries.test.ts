import type { NameShare } from "@librephotos/api-client";
import { choiceOf, EVERYONE, isComplete, sharedWhat, toggledGroup } from "./nameShareQueries";

const ANNA = { id: 1, username: "anna", first_name: "Anna", last_name: "Keller" };
const BEN = { id: 2, username: "ben", first_name: "Ben", last_name: "Keller" };
const SHARE: NameShare = { id: 5, owner: ANNA, recipient: BEN, everyone: true, groups: [], created_at: "2026-12-21T08:00:00Z" };
const FAMILY = { id: 3, name: "Family" };
const FRIENDS = { id: 4, name: "Friends" };

describe("name shares", () => {
  it("starts from everyone, or from the groups of the share", () => {
    expect(choiceOf(undefined)).toEqual(EVERYONE);
    expect(choiceOf(SHARE)).toEqual(EVERYONE);
    expect(choiceOf({ ...SHARE, everyone: false, groups: [FAMILY] })).toEqual({ everyone: false, group_ids: [3] });
  });

  it("never widens to everyone when the last group is taken away", () => {
    const family = toggledGroup(EVERYONE, 3);
    expect(family).toEqual({ everyone: false, group_ids: [3] });
    expect(toggledGroup(family, 4)).toEqual({ everyone: false, group_ids: [3, 4] });
    const none = toggledGroup(family, 3);
    expect(none).toEqual({ everyone: false, group_ids: [] });
    expect(isComplete(none)).toBe(false);
    expect(isComplete(family)).toBe(true);
    expect(isComplete(EVERYONE)).toBe(true);
  });

  it("says what a share covers", () => {
    expect(sharedWhat(SHARE, "Everyone")).toBe("Everyone");
    expect(sharedWhat({ ...SHARE, everyone: false, groups: [FAMILY, FRIENDS] }, "Everyone")).toBe("Family · Friends");
  });
});
