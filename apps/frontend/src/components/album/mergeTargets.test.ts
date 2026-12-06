import type { UserAlbumInfo } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { mergeRequest, mergeTargetChoices } from "./mergeTargets";

const album = (id: number, title: string, locked = false): UserAlbumInfo => ({
  id,
  title,
  locked,
  collection_ids: [],
  cover_photo: null,
  photo_count: 1,
  owner: { id: 1, username: "maria", first_name: "", last_name: "" },
  shared_to: [],
  created_on: "2026-10-01T00:00:00Z",
  favorited: false,
});

describe("mergeTargetChoices", () => {
  it("offers only the selected albums, a locked one disabled", () => {
    const albums = [album(1, "Porto"), album(2, "Lisbon", true), album(3, "Faro")];

    expect(mergeTargetChoices(albums, ["1", "2"])).toEqual([
      { value: "1", label: "Porto", disabled: false },
      { value: "2", label: "Lisbon", disabled: true },
    ]);
  });
});

describe("mergeRequest", () => {
  it("merges every other selected album into the one kept", () => {
    expect(mergeRequest(["1", "2", "3"], "2")).toEqual({ targetId: "2", sourceIds: ["1", "3"] });
  });
});
