import { z } from "zod";
import { DatePhotosGroup, PhotoHash } from "./common";

export const Tag = z.object({
  id: z.number(),
  name: z.string(),
  photo_count: z.number(),
});
export type Tag = z.infer<typeof Tag>;

const TagListEntry = Tag.extend({
  cover_photos: PhotoHash.array(),
});

export const TagListResponse = z.object({
  results: TagListEntry.array(),
});
export type TagListResponse = z.infer<typeof TagListResponse>;

export const TagAlbum = z.object({
  id: z.number(),
  name: z.string(),
  grouped_photos: DatePhotosGroup.array(),
});
export type TagAlbum = z.infer<typeof TagAlbum>;

export const TagAlbumResponse = z.object({
  results: TagAlbum,
});
export type TagAlbumResponse = z.infer<typeof TagAlbumResponse>;

export type CreateTagParams = { name: string };
export type RenameTagParams = { id: number; name: string; newName: string };
export type DeleteTagParams = { id: number; name: string };
export type TagPhotosParams = { id: number; name: string; photos: string[] };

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
