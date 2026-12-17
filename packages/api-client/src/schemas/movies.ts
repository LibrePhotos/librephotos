import { z } from "zod";
import { UuidString } from "./common";

export const MOVIE_ASPECTS = ["16:9", "9:16", "1:1", "4:3"] as const;
export type MovieAspect = (typeof MOVIE_ASPECTS)[number];

export const MOVIE_FRAME_SIZES: Readonly<Record<MovieAspect, readonly [number, number]>> = {
  "16:9": [1920, 1080],
  "9:16": [1080, 1920],
  "1:1": [1080, 1080],
  "4:3": [1440, 1080],
};

export const MOVIE_FPS = 30;
export const MOVIE_SAMPLE_RATE = 48000;
export const MOVIE_MAX_CLIPS = 200;
export const MOVIE_MAX_TITLES = 50;
export const MOVIE_MAX_SECONDS = 3600;
export const MOVIE_MAX_DOCUMENT_BYTES = 256 * 1024;
export const MOVIE_MUSIC_MAX_BYTES = 100 * 1024 * 1024;
export const MOVIE_SPEEDS = [0.5, 1, 1.5, 2] as const;
export const MOVIE_FITS = ["fit", "fill"] as const;
export const MOVIE_TITLE_SIZES = ["small", "medium", "large"] as const;
export const MOVIE_TITLE_POSITIONS = ["top", "center", "bottom"] as const;
export const MOVIE_EXPORT_STATES = ["none", "queued", "running", "done", "failed", "cancelled"] as const;

const between = (min: number, max: number) => z.number().min(min).max(max);
const MovieItemId = z.string().regex(/^[A-Za-z0-9_-]{1,36}$/);

export const MovieFit = z.enum(MOVIE_FITS);
export type MovieFit = z.infer<typeof MovieFit>;

export const MovieSpeed = z.literal(MOVIE_SPEEDS);
export type MovieSpeed = z.infer<typeof MovieSpeed>;

export const MovieVideoClip = z
  .strictObject({
    id: MovieItemId,
    photo_id: UuidString,
    kind: z.literal("video"),
    start: between(0, 86400),
    end: between(0, 86400),
    speed: MovieSpeed,
    volume: between(0, 2),
    fit: MovieFit,
    dissolve: between(0, 2),
  })
  .refine(clip => clip.end - clip.start >= 0.1, { error: "end must be at least 0.1 s after start", path: ["end"] });
export type MovieVideoClip = z.infer<typeof MovieVideoClip>;

export const MoviePhotoClip = z.strictObject({
  id: MovieItemId,
  photo_id: UuidString,
  kind: z.literal("photo"),
  duration: between(0.5, 30),
  fit: MovieFit,
  dissolve: between(0, 2),
});
export type MoviePhotoClip = z.infer<typeof MoviePhotoClip>;

export const MovieClip = z.discriminatedUnion("kind", [MovieVideoClip, MoviePhotoClip]);
export type MovieClip = z.infer<typeof MovieClip>;

export const MovieTitle = z.strictObject({
  id: MovieItemId,
  clip_id: MovieItemId,
  offset: between(0, MOVIE_MAX_SECONDS),
  duration: between(0.5, 30),
  text: z.string().min(1).max(200),
  size: z.enum(MOVIE_TITLE_SIZES),
  position: z.enum(MOVIE_TITLE_POSITIONS),
});
export type MovieTitle = z.infer<typeof MovieTitle>;

export const MovieMusic = z.strictObject({
  volume: between(0, 2),
  start: between(0, MOVIE_MAX_SECONDS),
  fade_out: z.boolean(),
});
export type MovieMusic = z.infer<typeof MovieMusic>;

export const MovieDocument = z
  .strictObject({
    version: z.literal(1),
    aspect: z.enum(MOVIE_ASPECTS),
    clips: MovieClip.array().max(MOVIE_MAX_CLIPS),
    titles: MovieTitle.array().max(MOVIE_MAX_TITLES),
    music: MovieMusic.nullable(),
  })
  .refine(document => new Set(document.clips.map(clip => clip.id)).size === document.clips.length, {
    error: "clip ids must be unique",
    path: ["clips"],
  })
  .refine(document => new Set(document.titles.map(title => title.id)).size === document.titles.length, {
    error: "title ids must be unique",
    path: ["titles"],
  })
  .refine(document => document.titles.every(title => document.clips.some(clip => clip.id === title.clip_id)), {
    error: "a title belongs to a clip of the movie",
    path: ["titles"],
  });
export type MovieDocument = z.infer<typeof MovieDocument>;

export const MovieExportState = z.enum(MOVIE_EXPORT_STATES);
export type MovieExportState = z.infer<typeof MovieExportState>;

export const MovieExport = z.object({
  state: MovieExportState,
  progress: z.number(),
  photo_id: UuidString.nullable(),
  image_hash: z.string().nullable(),
  error: z.string().nullable(),
  job_id: z.string().nullable(),
  version: z.number().nullable(),
});
export type MovieExport = z.infer<typeof MovieExport>;

export const MovieCover = z.object({
  image_hash: z.string(),
  thumbnail_version: z.number(),
  type: z.string(),
});
export type MovieCover = z.infer<typeof MovieCover>;

export const MovieSummary = z.object({
  id: UuidString,
  title: z.string(),
  aspect: z.enum(MOVIE_ASPECTS),
  duration: z.number(),
  clip_count: z.number(),
  covers: MovieCover.array(),
  version: z.number(),
  updated_at: z.string(),
  export: MovieExport,
});
export type MovieSummary = z.infer<typeof MovieSummary>;

export const MovieListResponse = MovieSummary.array();
export type MovieListResponse = z.infer<typeof MovieListResponse>;

export const MovieMedia = z.object({
  image_hash: z.string(),
  type: z.string(),
  duration: z.number().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  has_audio: z.boolean(),
  playback_type: z.string().nullable(),
  thumbnail_version: z.number(),
  trim_start: z.number().nullable(),
  trim_end: z.number().nullable(),
  available: z.boolean(),
  name: z.string().optional(),
  taken_at: z.string().nullable().optional(),
});
export type MovieMedia = z.infer<typeof MovieMedia>;

export const MovieMediaMap = z.record(z.string(), MovieMedia);
export type MovieMediaMap = z.infer<typeof MovieMediaMap>;

export const MovieMusicFile = z.object({
  name: z.string(),
  duration: z.number(),
});
export type MovieMusicFile = z.infer<typeof MovieMusicFile>;

export const Movie = MovieSummary.extend({
  document: MovieDocument,
  media: MovieMediaMap,
  music_file: MovieMusicFile.nullable(),
});
export type Movie = z.infer<typeof Movie>;

export const MovieCreate = z.object({
  title: z.string().min(1).max(200),
  photo_ids: UuidString.array().max(MOVIE_MAX_CLIPS).optional(),
  aspect: z.enum(MOVIE_ASPECTS).optional(),
});
export type MovieCreate = z.infer<typeof MovieCreate>;

export const MovieDuplicate = z.object({
  title: z.string().min(1).max(200).optional(),
});
export type MovieDuplicate = z.infer<typeof MovieDuplicate>;

export const MovieUpdate = z.object({
  title: z.string().min(1).max(200),
  document: MovieDocument,
  base_version: z.number().int().min(0),
});
export type MovieUpdate = z.infer<typeof MovieUpdate>;

export const MovieMediaRequest = z.object({
  photo_ids: UuidString.array().max(MOVIE_MAX_CLIPS),
});
export type MovieMediaRequest = z.infer<typeof MovieMediaRequest>;

export const MovieMediaResponse = z.object({ media: MovieMediaMap });
export type MovieMediaResponse = z.infer<typeof MovieMediaResponse>;

export type MovieExportStart = {
  baseVersion: number;
  titles: ReadonlyArray<{ id: string; png: Blob }>;
};

export function movieExportIsActive(exported: MovieExport): boolean {
  return exported.state === "queued" || exported.state === "running";
}
