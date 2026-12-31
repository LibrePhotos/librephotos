import { z } from "zod";
import { DatePhotosGroup, PhotoHash } from "./common";

export const Tag = z.object({
  id: z.number(),
  name: z.string(),
  photo_count: z.number(),
  parent: z.number().nullable().optional().default(null),
});
export type Tag = z.infer<typeof Tag>;

const TagListEntry = Tag.extend({
  cover_photos: PhotoHash.array(),
  child_count: z.number().optional().default(0),
  total_photo_count: z.number().optional(),
});
export type TagListEntry = z.infer<typeof TagListEntry>;

export const TagAncestor = z.object({
  id: z.number(),
  name: z.string(),
});
export type TagAncestor = z.infer<typeof TagAncestor>;

export const TagListResponse = z.object({
  results: TagListEntry.array(),
});
export type TagListResponse = z.infer<typeof TagListResponse>;

export const TagAlbum = z.object({
  id: z.number(),
  name: z.string(),
  grouped_photos: DatePhotosGroup.array(),
  parent: z.number().nullable().optional().default(null),
  ancestors: TagAncestor.array().optional().default([]),
  children: TagListEntry.array().optional().default([]),
  photo_count: z.number().optional(),
  total_photo_count: z.number().optional(),
});
export type TagAlbum = z.infer<typeof TagAlbum>;

export const TagAlbumResponse = z.object({
  results: TagAlbum,
});
export type TagAlbumResponse = z.infer<typeof TagAlbumResponse>;

export const TagRemoval = Tag.extend({
  removed: z.object({ tag: z.number(), photos: z.string().array() }).array().optional().default([]),
  removed_count: z.number().optional(),
});
export type TagRemoval = z.infer<typeof TagRemoval>;

export type CreateTagParams = { name: string; parent?: number | null };
export type RenameTagParams = { id: number; name: string; newName: string };
export type MoveTagParams = { id: number; name: string; parent: number | null };
export type DeleteTagParams = { id: number; name: string };

export const SmartTag = z.object({
  auto_apply: z.boolean(),
  threshold: z.number(),
  calibrated: z.boolean(),
  examples: z.number(),
  rejections: z.number(),
  automatic: z.number(),
  min_examples: z.number(),
});
export type SmartTag = z.infer<typeof SmartTag>;

export type SmartTagSettings = Partial<Pick<SmartTag, "auto_apply" | "threshold">>;

export const SmartTagSuggestions = z.object({
  calibrated: z.boolean(),
  results: z
    .object({
      image_hash: z.string(),
      video: z.boolean(),
      score: z.number(),
    })
    .array(),
});
export type SmartTagSuggestions = z.infer<typeof SmartTagSuggestions>;

export type SmartTagReview = { confirmed: string[]; rejected: string[] };

/** The tag list's rows, each with up to four cover photos. */
export type TagList = TagListResponse["results"];
