import type { PhotoBookPhoto } from "@librephotos/api-client";
import { DateTime } from "luxon";
import { parsePhotoTimestamp } from "../../../util/dateUtils";

export type CaptionPart = "date" | "place" | "caption";

export function captionDate(takenAt: string | null): string {
  if (takenAt === null) return "";
  const parsed = parsePhotoTimestamp(takenAt);
  return parsed.isValid ? parsed.toLocaleString(DateTime.DATE_MED) : "";
}

export function captionYears(takenAt: readonly (string | null)[]): string {
  const years = takenAt.flatMap(value => {
    if (value === null) return [];
    const parsed = parsePhotoTimestamp(value);
    return parsed.isValid ? [parsed.year] : [];
  });
  if (years.length === 0) return "";
  const first = Math.min(...years);
  const last = Math.max(...years);
  return first === last ? String(first) : `${first} – ${last}`;
}

export function captionFor(
  photo: Pick<PhotoBookPhoto, "taken_at" | "place" | "caption">,
  parts: readonly CaptionPart[]
): string {
  const values = parts.map(part => {
    if (part === "date") return captionDate(photo.taken_at);
    if (part === "place") return photo.place ?? "";
    return photo.caption ?? "";
  });
  return values
    .map(value => value.trim())
    .filter(value => value.length > 0)
    .join(" · ");
}
