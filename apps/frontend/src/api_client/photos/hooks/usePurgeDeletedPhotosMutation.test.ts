import { describe, expect, it } from "vitest";
import { ApiError } from "../../apiError";
import { trashNowOf } from "./usePurgeDeletedPhotosMutation";

const refusal = (status: number, entry: Record<string, string>) =>
  new ApiError("Conflict", status, "The trash changed", "/photosedit/delete/", { errors: [entry] });

describe("trashNowOf", () => {
  it("reads the count and the snapshot of a 409 selection_changed", () => {
    expect(
      trashNowOf(refusal(409, { code: "selection_changed", count: "3", snapshot_at: "2026-12-01T10:00:00Z" }))
    ).toEqual({ count: 3, snapshotAt: "2026-12-01T10:00:00Z" });
  });

  it("is null for any other failure", () => {
    expect(trashNowOf(refusal(409, { code: "name_conflict", count: "3" }))).toBeNull();
    expect(trashNowOf(refusal(500, { code: "selection_changed", count: "3" }))).toBeNull();
    expect(trashNowOf(refusal(409, { code: "selection_changed" }))).toBeNull();
    expect(trashNowOf(new Error("offline"))).toBeNull();
  });
});
