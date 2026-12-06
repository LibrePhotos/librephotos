import type { User, UserSettingDefaults } from "@librephotos/api-client";
import type { ParseKeys } from "i18next";
import { plainDataEqual } from "../../util/helpers";
import { readSavedList } from "./savedRuleList";

type Setting = keyof UserSettingDefaults;
type Labels = readonly (readonly [Setting, ParseKeys])[];

const PHOTOS: Labels = [
  ["save_metadata_to_disk", "settings.sync"],
  ["favorite_min_rating", "usersettings.photos.favoritestars"],
  ["default_timezone", "usersettings.photos.timezone"],
  ["default_creator", "rights.default.title"],
  ["default_copyright", "rights.default.title"],
  ["default_license", "rights.default.title"],
  ["datetime_rules", "usersettings.photos.dates"],
  ["burst_detection_rules", "usersettings.photos.series"],
  ["duplicate_sensitivity", "usersettings.photos.duplicates"],
  ["duplicate_clear_existing", "usersettings.photos.duplicates"],
  ["transcode_videos", "usersettings.photos.videos"],
];

const RECOGNITION: Labels = [
  ["confidence", "usersettings.recognition.things"],
  ["semantic_search_topk", "usersettings.recognition.lookalikes"],
  ["min_face_size", "usersettings.recognition.smallfaces"],
  ["min_cluster_size", "usersettings.recognition.groupsize"],
  ["min_samples", "usersettings.recognition.strictness"],
  ["cluster_selection_epsilon", "usersettings.recognition.joining"],
  ["save_face_tags_to_disk", "usersettings.recognition.nametags"],
  ["llm_settings", "usersettings.recognition.captions"],
];

const SHARING: Labels = [["public_sharing_defaults", "usersettings.sharing.links"]];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const switches = (entries: readonly unknown[]) =>
  entries.map(entry => (isRecord(entry) ? { id: entry.id, enabled: entry.enabled } : entry));
const byId = (entries: readonly unknown[]) =>
  switches(entries)
    .map(entry => JSON.stringify(entry))
    .sort();
const order = (entries: readonly unknown[]) => entries.map(entry => (isRecord(entry) ? entry.id : entry));

function isStandard(setting: Setting, value: unknown, standard: unknown): boolean {
  if (value === undefined || standard === undefined) return true;
  if (setting === "datetime_rules") {
    return plainDataEqual(order(readSavedList(value)), order(readSavedList(standard)));
  }
  if (setting === "burst_detection_rules") {
    return plainDataEqual(byId(readSavedList(value)), byId(readSavedList(standard)));
  }
  if (isRecord(value) && isRecord(standard)) return plainDataEqual({ ...standard, ...value }, standard);
  return plainDataEqual(value, standard);
}

function changedIn(labels: Labels, user: User, defaults: UserSettingDefaults): ParseKeys[] {
  const changed = labels.flatMap(([setting, label]) =>
    isStandard(setting, user[setting], defaults[setting]) ? [] : [label]
  );
  return [...new Set(changed)];
}

export type ChangedSettings = Readonly<Record<"photos" | "recognition" | "sharing", readonly ParseKeys[]>>;

export function changedSettings(user: User, defaults: UserSettingDefaults | undefined): ChangedSettings {
  if (!defaults) return { photos: [], recognition: [], sharing: [] };
  return {
    photos: changedIn(PHOTOS, user, defaults),
    recognition: changedIn(RECOGNITION, user, defaults),
    sharing: changedIn(SHARING, user, defaults),
  };
}
