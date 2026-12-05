import type { User, UserSettingDefaults } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { testUser } from "../whatsnew/whatsNewFixture.test-utils";
import { changedSettings } from "./changedSettings";

const DATE_RULES = [
  { id: 1, name: "Timezone from EXIF" },
  { id: 2, name: "File name" },
] as const;
const BURST_RULES = [
  { id: 1, name: "EXIF", enabled: true },
  { id: 2, name: "Similar", enabled: false },
] as const;

const NOTHING_SHARED = {
  share_location: false,
  share_camera_info: false,
  share_timestamps: false,
  share_captions: false,
  share_faces: false,
};

const DEFAULTS: UserSettingDefaults = {
  confidence: 0.1,
  semantic_search_topk: 100,
  min_face_size: 0,
  min_cluster_size: 0,
  min_samples: 1,
  cluster_selection_epsilon: 0.05,
  save_metadata_to_disk: "OFF",
  save_face_tags_to_disk: false,
  favorite_min_rating: 4,
  rating_mode: "favorite",
  transcode_videos: false,
  default_timezone: "UTC",
  default_license: "",
  default_creator: "",
  default_copyright: "",
  datetime_rules: JSON.stringify(DATE_RULES),
  burst_detection_rules: JSON.stringify(BURST_RULES),
  duplicate_sensitivity: "normal",
  duplicate_clear_existing: false,
  public_sharing_defaults: { ...NOTHING_SHARED },
  llm_settings: { enabled: false },
};

const changed = (patch: Partial<User>) => changedSettings(testUser({ ...DEFAULTS, ...patch }), DEFAULTS);

describe("changedSettings", () => {
  it("finds nothing in a user who changed nothing", () => {
    expect(changed({})).toEqual({ photos: [], recognition: [], sharing: [] });
  });

  it("names each changed setting in its own area", () => {
    expect(changed({ default_timezone: "Europe/Berlin", min_samples: 3, llm_settings: { enabled: true } })).toEqual({
      photos: ["usersettings.photos.timezone"],
      recognition: ["usersettings.recognition.strictness", "usersettings.recognition.captions"],
      sharing: [],
    });
  });

  it("names two settings with the same label once", () => {
    expect(changed({ default_creator: "Anna", default_copyright: "Anna" }).photos).toEqual(["rights.default.title"]);
  });

  it("notices another order of the date rules, but not another wording of a rule", () => {
    const [first, second] = DATE_RULES;
    expect(changed({ datetime_rules: JSON.stringify([second, first]) }).photos).toEqual(["usersettings.photos.dates"]);
    expect(changed({ datetime_rules: JSON.stringify([{ ...first, name: "renamed" }, second]) }).photos).toEqual([]);
  });

  it("notices a burst rule switched on, but not another order of the rules", () => {
    const [first, second] = BURST_RULES;
    expect(changed({ burst_detection_rules: JSON.stringify([second, first]) }).photos).toEqual([]);
    expect(changed({ burst_detection_rules: JSON.stringify([first, { ...second, enabled: true }]) }).photos).toEqual([
      "usersettings.photos.series",
    ]);
  });

  it("notices one changed switch of the public links", () => {
    expect(changed({ public_sharing_defaults: { ...NOTHING_SHARED, share_faces: true } }).sharing).toEqual([
      "usersettings.sharing.links",
    ]);
  });

  it("says nothing while the standard is not known", () => {
    expect(changedSettings(testUser({ min_samples: 9 }), undefined)).toEqual({
      photos: [],
      recognition: [],
      sharing: [],
    });
  });
});
