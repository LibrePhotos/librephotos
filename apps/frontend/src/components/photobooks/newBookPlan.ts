import {
  endpoints,
  PHOTO_BOOK_MAX_PHOTO_IDS,
  type ApiClient,
  type PhotoBookPhotoMap,
  type PhotoBookSize,
  type PigPhoto,
} from "@librephotos/api-client";
import { DEFAULT_GAP, DEFAULT_MARGIN } from "../photobook/document/pages";
import { aspectFrom } from "../photobook/editor/photoAspect";
import { fillBook, type FillOptions, type FillPhoto, type FillResult } from "../photobook/layout/fill";
import type { Density } from "../photobook/layout/fillGroups";

export type NewBookChoices = Readonly<{
  size: PhotoBookSize;
  density: Density;
  title: string;
  captions: boolean;
}>;

export function fillPhotos(photos: readonly PigPhoto[]): FillPhoto[] {
  return photos.map(photo => ({
    id: photo.id,
    aspectRatio: Number.isFinite(photo.aspectRatio) && photo.aspectRatio > 0 ? photo.aspectRatio : null,
    takenAt: photo.date ?? null,
  }));
}

export function placeOf(location: string | undefined): string {
  if (!location) return "";
  return location
    .split(",")
    .map(part => part.trim())
    .filter(part => part.length > 0)
    .slice(0, 2)
    .join(", ");
}

function placesOf(photos: readonly PigPhoto[]): Record<string, string> {
  const places: Record<string, string> = {};
  for (const photo of photos) {
    const place = placeOf(photo.location);
    if (place.length > 0) places[photo.id] = place;
  }
  return places;
}

function fillOptions(choices: NewBookChoices, places: Readonly<Record<string, string>>): FillOptions {
  return {
    size: choices.size,
    margin: DEFAULT_MARGIN,
    gap: DEFAULT_GAP,
    density: choices.density,
    captions: choices.captions ? "date-place" : "none",
    title: choices.title.trim(),
    places,
  };
}

export function planBook(photos: readonly PigPhoto[], choices: NewBookChoices): FillResult {
  return fillBook(fillPhotos(photos), fillOptions(choices, placesOf(photos)));
}

export async function fetchBookPhotos(client: ApiClient, photoIds: readonly string[]): Promise<PhotoBookPhotoMap> {
  const known: PhotoBookPhotoMap = {};
  for (let start = 0; start < photoIds.length; start += PHOTO_BOOK_MAX_PHOTO_IDS) {
    const answer = await endpoints.fetchPhotoBookPhotos(
      client,
      photoIds.slice(start, start + PHOTO_BOOK_MAX_PHOTO_IDS)
    );
    Object.assign(known, answer.photos);
  }
  return known;
}

export function planKnownBook(
  photos: readonly PigPhoto[],
  choices: NewBookChoices,
  known: PhotoBookPhotoMap
): FillResult {
  const fill = fillPhotos(photos).map(photo => {
    const info = known[photo.id];
    if (info === undefined) return photo;
    return {
      id: photo.id,
      aspectRatio: aspectFrom(info) ?? photo.aspectRatio,
      takenAt: info.taken_at ?? photo.takenAt,
      focus: info.focus,
    };
  });
  const places: Record<string, string> = placesOf(photos);
  for (const [id, info] of Object.entries(known)) {
    const place = info.place?.trim() ?? "";
    if (place.length > 0) places[id] = place;
  }
  return fillBook(fill, fillOptions(choices, places));
}
