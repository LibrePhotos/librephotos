import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../apiError";
import type { PhotoSelection } from "../photoSelection";
import { reportPurge, trashNowOf } from "./usePurgeDeletedPhotosMutation";

const stubs = vi.hoisted(() => ({
  removePhotos: vi.fn<(count: number) => void>(),
  trashKeptDriveAway: vi.fn<(count: number) => void>(),
  trashKeptUnrecognised: vi.fn<(count: number) => void>(),
}));

vi.mock("../../../service/notifications", () => ({ notification: stubs }));

beforeEach(() => vi.clearAllMocks());

const refusal = (status: number, entry: Record<string, string>) =>
  new ApiError("Conflict", status, "The trash changed", "/photosedit/delete/", { errors: [entry] });

describe("reportPurge", () => {
  const chosen: PhotoSelection = { select_all: false, image_hashes: ["a", "b", "c"] };

  it("says only what was deleted when every file was reachable", () => {
    reportPurge({ status: true, deleted: ["a", "b", "c"], not_deleted: [], drive_away_count: 0 }, chosen);
    expect(stubs.removePhotos).toHaveBeenCalledWith(3);
    expect(stubs.trashKeptDriveAway).not.toHaveBeenCalled();
  });

  it("claims nothing deleted when the drive of all photos is away", () => {
    reportPurge({ status: false, deleted: [], not_deleted: ["a", "b", "c"], drive_away_count: 3 }, chosen);
    expect(stubs.removePhotos).not.toHaveBeenCalled();
    expect(stubs.trashKeptDriveAway).toHaveBeenCalledWith(3);
  });

  it("claims nothing deleted when no file was recognised", () => {
    reportPurge({ status: true, deleted: [], not_deleted: ["a"], drive_away_count: 0, unrecognised_count: 1 }, chosen);
    expect(stubs.removePhotos).not.toHaveBeenCalled();
    expect(stubs.trashKeptUnrecognised).toHaveBeenCalledWith(1);
  });

  it("says both when the drive of some photos is away", () => {
    reportPurge({ status: true, count: 9, drive_away_count: 2 }, { select_all: true, query: {}, excluded_hashes: [] });
    expect(stubs.removePhotos).toHaveBeenCalledWith(9);
    expect(stubs.trashKeptDriveAway).toHaveBeenCalledWith(2);
  });
});

describe("trashNowOf", () => {
  it("reads the count and the snapshot of a 409 selection_changed", () => {
    expect(
      trashNowOf(
        refusal(409, {
          code: "selection_changed",
          count: "3",
          snapshot_at: "2026-12-01T10:00:00Z",
          snapshot_digest: "d2",
        })
      )
    ).toEqual({ count: 3, snapshot: { at: "2026-12-01T10:00:00Z", digest: "d2" } });
  });

  it("reads a 409 of a server without the digest", () => {
    expect(
      trashNowOf(refusal(409, { code: "selection_changed", count: "3", snapshot_at: "2026-12-01T10:00:00Z" }))
    ).toEqual({ count: 3, snapshot: { at: "2026-12-01T10:00:00Z", digest: null } });
  });

  it("is null for any other failure", () => {
    expect(trashNowOf(refusal(409, { code: "name_conflict", count: "3" }))).toBeNull();
    expect(trashNowOf(refusal(500, { code: "selection_changed", count: "3" }))).toBeNull();
    expect(trashNowOf(refusal(409, { code: "selection_changed" }))).toBeNull();
    expect(trashNowOf(new Error("offline"))).toBeNull();
  });
});
