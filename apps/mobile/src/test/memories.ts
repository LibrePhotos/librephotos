import { FetchMemoriesResponse, Rewind, type PigPhoto } from "@librephotos/api-client";

let next = 0;

export function pigPhoto(hash: string, type: "image" | "video" = "image"): Record<string, unknown> {
  next += 1;
  return {
    id: `00000000-0000-4000-8000-${String(next).padStart(12, "0")}`,
    image_hash: hash,
    aspectRatio: 1,
    type,
  };
}

export function memoryJson(overrides: Record<string, unknown> & { items: Record<string, unknown>[] }) {
  return {
    id: "years_ago-2024",
    type: "years_ago",
    years_ago: 2,
    year: 2024,
    date: "2024-08-24",
    start_date: "2024-08-23",
    end_date: "2024-08-25",
    location: "Rome, Italy",
    numberOfItems: overrides.items.length,
    cover: overrides.items[0],
    ...overrides,
  };
}

export function memoriesJson(memories: Record<string, unknown>[]) {
  const body = { date: "2026-08-24", window_days: 1, results: memories };
  FetchMemoriesResponse.parse(body);
  return body;
}

export function rewindJson(overrides: Partial<Record<keyof Rewind, unknown>> = {}) {
  const photo: PigPhoto[] = [];
  const body = {
    year: 2026,
    photo_count: 120,
    video_count: 4,
    months: [1, 2, 3, 40, 5, 6, 7, 8, 9, 10, 11, 12],
    busiest_day: { date: "2026-04-12", count: 31 },
    busiest_day_photos: photo,
    cover_photos: photo,
    people: [{ id: 1, name: "Ada", photo_count: 42, face_url: null }],
    place_count: 3,
    country_count: 2,
    top_places: [{ name: "Rome", photo_count: 20 }],
    ...overrides,
  };
  Rewind.parse(body);
  return body;
}
