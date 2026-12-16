import { z } from "zod";
import { IntegerId, PigPhoto } from "./common";

export enum MemoryType {
  YEARS_AGO = "years_ago",
  MONTH_YEARS_AGO = "month_years_ago",
  BIRTHDAY = "birthday",
}

export const MemoryPerson = z.object({
  id: IntegerId,
  name: z.string(),
});
export type MemoryPerson = z.infer<typeof MemoryPerson>;

/**
 * The most photos per memory the backend will return (its
 * MAX_ITEMS_PER_MEMORY). The gallery and the all-memories slideshow ask for
 * this; a memory bigger than it says so through `numberOfItems`.
 */
export const MAX_MEMORY_ITEMS = 200;

/** One memory of `GET /memories` ("On this day", api/views/memories.py, issue #844). */
export const Memory = z.object({
  id: z.string(),
  type: z.enum(MemoryType),
  years_ago: z.number(),
  year: z.number(),
  // The day worth naming, and the span the memory actually covers.
  date: z.string(),
  start_date: z.string(),
  end_date: z.string(),
  location: z.string().default(""),
  person: MemoryPerson.nullable().default(null),
  age: z.number().nullable().default(null),
  // The full size of the memory; `items` is capped by the backend.
  numberOfItems: z.number(),
  cover: PigPhoto,
  items: PigPhoto.array(),
});
export type Memory = z.infer<typeof Memory>;

export const FetchMemoriesResponse = z.object({
  date: z.string(),
  window_days: z.number(),
  results: Memory.array(),
});
export type FetchMemoriesResponse = z.infer<typeof FetchMemoriesResponse>;
