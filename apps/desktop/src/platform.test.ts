import { describe, expect, it } from "vitest";
import { pickerExtensions } from "./platform";

describe("the endings the file picker shows", () => {
  it("have both cases where the picker tells them apart", () => {
    expect(pickerExtensions(["jpg", "cr3"], true)).toEqual(["jpg", "cr3", "JPG", "CR3"]);
    expect(pickerExtensions(["jpg"], false)).toEqual(["jpg"]);
  });
});
