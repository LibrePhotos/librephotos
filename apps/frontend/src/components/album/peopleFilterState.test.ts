import { describe, expect, it } from "vitest";
import {
  HiddenPeopleParam,
  isPeopleFiltered,
  MinPhotosParam,
  peopleFilterFromSearch,
  peopleFilterSearch,
  peopleListFilter,
  stillListed,
} from "./peopleFilterState";

describe("the People page's filter (#3038)", () => {
  it("reads the URL, dropping what is no filter", () => {
    expect(HiddenPeopleParam.parse("yes")).toBeUndefined();
    expect(MinPhotosParam.parse(1)).toBeUndefined();
    expect(MinPhotosParam.parse(2.5)).toBeUndefined();
    expect(MinPhotosParam.parse(3)).toBe(3);
    expect(peopleFilterFromSearch({ hidden: true, min: 3 })).toEqual({ hidden: true, minPhotos: 3 });
    expect(peopleFilterFromSearch({})).toEqual({ hidden: false, minPhotos: undefined });
  });

  it("writes only a filter that narrows the list", () => {
    expect(peopleFilterSearch({ hidden: false, minPhotos: 1 })).toEqual({ hidden: undefined, min: undefined });
    expect(peopleFilterSearch({ hidden: true, minPhotos: 4 })).toEqual({ hidden: true, min: 4 });
  });

  it("knows when the list is narrowed", () => {
    expect(isPeopleFiltered({ hidden: false })).toBe(false);
    expect(isPeopleFiltered({ hidden: true })).toBe(true);
    expect(isPeopleFiltered({ hidden: false, minPhotos: 2 })).toBe(true);
  });

  it("asks the server for the people shown or the hidden ones", () => {
    expect(peopleListFilter({ hidden: false })).toEqual({ visibility: "shown", minPhotos: undefined });
    expect(peopleListFilter({ hidden: true, minPhotos: 2 })).toEqual({ visibility: "hidden", minPhotos: 2 });
  });

  it("keeps only the selected people the page still lists, in its order", () => {
    const people = [{ id: "1" }, { id: "2" }, { id: "3" }];
    expect(stillListed(new Set(["3", "9", "1"]), people)).toEqual(["1", "3"]);
  });
});
