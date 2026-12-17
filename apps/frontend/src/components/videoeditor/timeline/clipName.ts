import type { MovieMedia } from "@librephotos/api-client";
import { DateTime } from "luxon";
import { parsePhotoTimestamp } from "../../../util/dateUtils";

export function clipName(media: Pick<MovieMedia, "name" | "taken_at"> | undefined): string | null {
  const name = media?.name?.trim() ?? "";
  if (name.length > 0) return name;
  const taken = media?.taken_at ?? null;
  if (taken === null) return null;
  const day = parsePhotoTimestamp(taken);
  return day.isValid ? day.toLocaleString(DateTime.DATE_MED) : null;
}

export function mediaMissing(media: Pick<MovieMedia, "available"> | undefined): boolean {
  return media === undefined || !media.available;
}
