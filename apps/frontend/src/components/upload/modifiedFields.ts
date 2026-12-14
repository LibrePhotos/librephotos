import { fromUnixSeconds } from "../../util/dateUtils";

export function modifiedFields(file: File): { device_modified_at: string; device_tz_offset: string } {
  return {
    device_modified_at: String(file.lastModified),
    device_tz_offset: String(fromUnixSeconds(file.lastModified / 1000).offset),
  };
}
