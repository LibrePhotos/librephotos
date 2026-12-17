import { DateTime } from "luxon";
import { parsePhotoTimestamp } from "../../util/dateUtils";

export type MovieSource = Readonly<{ id: string; date?: string | null }>;

function captureTime(source: MovieSource): number {
  if (!source.date) return Number.POSITIVE_INFINITY;
  const millis = parsePhotoTimestamp(source.date).toMillis();
  return Number.isFinite(millis) ? millis : Number.POSITIVE_INFINITY;
}

export function byCaptureTime<T extends MovieSource>(sources: readonly T[]): T[] {
  return sources
    .map((source, index) => ({ source, index, time: captureTime(source) }))
    .sort((a, b) => a.time - b.time || a.index - b.index)
    .map(entry => entry.source);
}

export function defaultMovieTitle(sources: readonly MovieSource[], today: DateTime): string {
  const dates = sources
    .map(source => (source.date ? parsePhotoTimestamp(source.date) : null))
    .filter((date): date is DateTime<true> => date !== null && date.isValid);
  const first = dates.reduce<DateTime | null>((a, b) => (a === null || b < a ? b : a), null);
  const last = dates.reduce<DateTime | null>((a, b) => (a === null || b > a ? b : a), null);
  if (first === null || last === null) return today.toLocaleString(DateTime.DATE_FULL);
  if (first.hasSame(last, "day")) return first.toLocaleString(DateTime.DATE_FULL);
  if (first.hasSame(last, "month")) return first.toLocaleString({ month: "long", year: "numeric" });
  if (first.hasSame(last, "year")) {
    return `${first.toLocaleString({ month: "long" })} – ${last.toLocaleString({ month: "long", year: "numeric" })}`;
  }
  return `${first.toLocaleString({ month: "long", year: "numeric" })} – ${last.toLocaleString({ month: "long", year: "numeric" })}`;
}
