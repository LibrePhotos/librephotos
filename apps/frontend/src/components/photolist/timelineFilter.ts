import { NO_TIMELINE_FILTER, type BulkPhotoQuery } from "@librephotos/api-client";
import type { ColorLabel, Pick, PickFilter, User } from "@librephotos/api-client";

// The main timeline's filter (issue #2130). The same four keys are saved as
// the user's default (User.default_timeline_filter) and resolved by the
// backend in api/albums/timeline_filter.py.
type TimelineMedia = "all" | "photos" | "videos";

export type TimelineFilter = {
  media: TimelineMedia;
  hide_screenshots: boolean;
  hide_documents: boolean;
  favorites: boolean;
  color_label?: ColorLabel;
  pick?: PickFilter;
};

export type SavedTimelineFilter = User["default_timeline_filter"];

export const SHOW_EVERYTHING: TimelineFilter = {
  media: "all",
  hide_screenshots: false,
  hide_documents: false,
  favorites: false,
};

const KEYS = ["media", "hide_screenshots", "hide_documents", "favorites", "color_label", "pick"] as const;

function isTimelineMedia(value: unknown): value is TimelineMedia {
  return value === "all" || value === "photos" || value === "videos";
}

// The saved default with its missing keys filled in.
export function savedTimelineFilter(saved: SavedTimelineFilter | undefined, showsLabels: boolean): TimelineFilter {
  return {
    media: isTimelineMedia(saved?.media) ? saved.media : "all",
    hide_screenshots: saved?.hide_screenshots === true,
    hide_documents: saved?.hide_documents === true,
    favorites: saved?.favorites === true,
    color_label: showsLabels ? saved?.color_label : undefined,
    pick: showsLabels ? saved?.pick : undefined,
  };
}

export function sameTimelineFilter(a: TimelineFilter, b: TimelineFilter) {
  return KEYS.every(key => a[key] === b[key]);
}

export const hidesFromTimeline = (filter: TimelineFilter): boolean => !sameTimelineFilter(filter, SHOW_EVERYTHING);

// The params the timeline sends to /albums/date/list/ and /albums/date/<id>/.
// The filter is resolved here, from the default this page shows, and sent in
// full (never as apply_default), so the server answers for exactly the filter
// in the query key and on screen. Neutral keys are left out.
export function timelineFilterToParams(filter: TimelineFilter | undefined): Record<string, string> {
  const params: Record<string, string> = {};
  if (!filter) return params;
  if (filter.media !== "all") params.media = filter.media;
  if (filter.hide_screenshots) params.hide_screenshots = "true";
  if (filter.hide_documents) params.hide_documents = "true";
  if (filter.favorites) params.favorite = "true";
  if (filter.color_label) params.color_label = filter.color_label;
  if (filter.pick) params.pick = filter.pick;
  return params;
}

// The same filter as a select-all query: "select all, then delete" on the
// timeline must act on what it shows, never on screenshots it hides. The
// timeline never shows archived photos (#545), whatever the filter, so every
// timeline request and select-all leaves them out; the query key needs no slot
// for it.
export function timelineFilterToBulkQuery(filter: TimelineFilter): BulkPhotoQuery {
  const query: BulkPhotoQuery = { archived: false };
  if (filter.media !== "all") query.media = filter.media;
  if (filter.hide_screenshots) query.hide_screenshots = true;
  if (filter.hide_documents) query.hide_documents = true;
  if (filter.favorites) query.favorite = true;
  if (filter.color_label) query.color_label = filter.color_label;
  if (filter.pick) query.pick = filter.pick;
  return query;
}

// A stable query-key slot for the filter; NO_TIMELINE_FILTER ("none") when nothing filters, the same
// slot the package's unfiltered date-album queries use.
export function timelineFilterKey(filter: TimelineFilter | undefined): string {
  const params = timelineFilterToParams(filter);
  const keys = Object.keys(params).sort();
  return keys.length ? keys.map(key => `${key}=${params[key]}`).join("&") : NO_TIMELINE_FILTER;
}

export type TimelineItem = {
  video: boolean;
  is_screenshot: boolean;
  is_document: boolean;
  /** At or above the owner's favorite threshold (`isFavorite`). */
  favorite: boolean;
  color_label?: ColorLabel;
  pick?: Pick;
};

const PICKS_SHOWN: Readonly<Record<PickFilter, readonly Pick[]>> = {
  picked: ["picked"],
  rejected: ["rejected"],
  not_rejected: ["none", "picked"],
};

function labelsShow(filter: TimelineFilter, item: TimelineItem) {
  if (filter.color_label && filter.color_label !== (item.color_label ?? "none")) return false;
  return !filter.pick || PICKS_SHOWN[filter.pick].includes(item.pick ?? "none");
}

// Whether `filter` lets `item` into the timeline, for the lightbox's
// "where does this appear" line. Mirrors TimelineFilter.q in the backend.
export function timelineFilterShows(filter: TimelineFilter, item: TimelineItem) {
  if (filter.media === "photos" && item.video) return false;
  if (filter.media === "videos" && !item.video) return false;
  if (filter.hide_screenshots && item.is_screenshot) return false;
  if (filter.hide_documents && item.is_document) return false;
  if (filter.favorites && !item.favorite) return false;
  return labelsShow(filter, item);
}
