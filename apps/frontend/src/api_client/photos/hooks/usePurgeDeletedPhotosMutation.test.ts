import { describe, expect, it } from "vitest";
import { ApiError } from "../../apiError";
import { selectionChangedCount } from "./usePurgeDeletedPhotosMutation";

const refusal = (status: number, entry: Record<string, string>) =>
  new ApiError("Conflict", status, "The trash changed", "/photosedit/delete/", { errors: [entry] });

describe("selectionChangedCount", () => {
  it("reads the count of a 409 selection_changed", () => {
    expect(selectionChangedCount(refusal(409, { code: "selection_changed", count: "3" }))).toBe(3);
  });

  it("is null for any other failure", () => {
    expect(selectionChangedCount(refusal(409, { code: "name_conflict", count: "3" }))).toBeNull();
    expect(selectionChangedCount(refusal(500, { code: "selection_changed", count: "3" }))).toBeNull();
    expect(selectionChangedCount(refusal(409, { code: "selection_changed" }))).toBeNull();
    expect(selectionChangedCount(new Error("offline"))).toBeNull();
  });
});
