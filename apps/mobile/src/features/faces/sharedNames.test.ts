import { ApiError } from "@librephotos/api-client";
import {
  acceptTarget,
  askAbout,
  forgotten,
  makesPerson,
  nameTakenBy,
  pickedCard,
  remembered,
  shownName,
  undoneIn,
  type NamedEntry,
  type SharedCard,
} from "./sharedNames";

const ANNA = { id: 1, username: "anna", first_name: "Anna", last_name: "Keller" };
const GERDA: SharedCard = { id: 40, name: "Gerda", from: ANNA, face_count: 6, existing_person: null };
const OWN_GERDA = { id: 7, name: "Gerda" };
const TAKEN: SharedCard = { ...GERDA, existing_person: OWN_GERDA };

const entry = (key: number, person: { id: number; name: string }, made: boolean, undone = false): NamedEntry => ({
  key,
  suggestionId: GERDA.id,
  person,
  made,
  undone,
});

describe("shared names on the phone", () => {
  it("asks about a person of the user's own with that name, once", () => {
    expect(askAbout(GERDA, [])).toBeNull();
    expect(askAbout(TAKEN, [])).toEqual(OWN_GERDA);
    expect(askAbout(TAKEN, [entry(1, OWN_GERDA, false)])).toBeNull();
  });

  it("does not ask about the person an undone Yes of the card made", () => {
    const made = { id: 9, name: "Gerda" };
    const card = { ...GERDA, existing_person: made };
    expect(askAbout(card, [entry(1, made, true, true)])).toBeNull();
    expect(askAbout(TAKEN, [entry(1, made, true, true)])).toEqual(OWN_GERDA);
  });

  it("sends the name it shows, then the person the first Yes went to", () => {
    expect(acceptTarget(GERDA, [], {})).toEqual({ name: "Gerda" });
    expect(acceptTarget(GERDA, [entry(1, { id: 9, name: "Gerda" }, true)], {})).toEqual({ personId: 9 });
    expect(acceptTarget(GERDA, [entry(1, { id: 9, name: "Gerda" }, true, true)], {})).toEqual({ personId: 9 });
    expect(acceptTarget(GERDA, [], { personId: 7 })).toEqual({ personId: 7 });
    expect(acceptTarget(GERDA, [entry(1, { id: 9, name: "Gerda" }, true)], { newName: "Oma" })).toEqual({ name: "Oma" });
  });

  it("knows when a Yes makes the person", () => {
    expect(makesPerson(GERDA, [], {})).toBe(true);
    expect(makesPerson(GERDA, [], { personId: 7 })).toBe(false);
    expect(makesPerson(GERDA, [], { newName: "Oma" })).toBe(false);
    expect(makesPerson(GERDA, [entry(1, OWN_GERDA, false)], {})).toBe(false);
    expect(makesPerson(GERDA, [entry(1, { id: 9, name: "Gerda" }, true, true)], {})).toBe(true);
  });

  it("keeps an undone Yes only when it made the person", () => {
    const memory = remembered(remembered([], entry(1, OWN_GERDA, false)), entry(2, { id: 9, name: "Gerda" }, true));
    expect(undoneIn(memory, 1)).toEqual([entry(2, { id: 9, name: "Gerda" }, true)]);
    expect(undoneIn(memory, 2)).toEqual([entry(1, OWN_GERDA, false), entry(2, { id: 9, name: "Gerda" }, true, true)]);
    expect(forgotten(memory, GERDA.id)).toEqual([]);
  });

  it("shows the name the user gave", () => {
    expect(shownName(GERDA, [])).toBe("Gerda");
    expect(shownName(GERDA, [entry(1, { id: 5, name: "Oma" }, false)])).toBe("Oma");
  });

  it("reads the person of a name_taken answer", () => {
    const body = { errors: [{ field: "name", message: "taken", code: "name_taken", existing_person: OWN_GERDA }] };
    expect(nameTakenBy(new ApiError(409, "/faces/name-suggestions/40/accept/", "taken", body))).toEqual(OWN_GERDA);
    expect(nameTakenBy(new ApiError(404, "/faces/name-suggestions/40/accept/", "gone", {}))).toBeNull();
    expect(nameTakenBy(new Error("offline"))).toBeNull();
  });

  it("shows the first card until the user picks a person", () => {
    const other = { ...GERDA, id: 41, name: "Tiger" };
    expect(pickedCard([], null, false)).toBeNull();
    expect(pickedCard([GERDA, other], null, false)).toBe(GERDA);
    expect(pickedCard([GERDA, other], null, true)).toBeNull();
    expect(pickedCard([GERDA, other], 41, true)).toBe(other);
    expect(pickedCard([GERDA], 41, false)).toBe(GERDA);
  });
});
