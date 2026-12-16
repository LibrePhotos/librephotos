import { fromUnixSeconds } from "../../util/dateUtils";
import { readSavedList } from "../settings/savedRuleList";

const readsFileTime = (rule: unknown) =>
  typeof rule === "object" && rule !== null && "rule_type" in rule && rule.rule_type === "filesystem";

export function modifiedFields(file: File, dateRules: unknown): Record<string, string> {
  if (!readSavedList(dateRules).some(readsFileTime)) return {};
  return {
    device_modified_at: String(file.lastModified),
    device_tz_offset: String(fromUnixSeconds(file.lastModified / 1000).offset),
  };
}
