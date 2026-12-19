import { MovieDocument, type MovieClip, type MovieMedia } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import {
  addTitle,
  appendClips,
  editTitle,
  emptyDocument,
  insertClips,
  moveClip,
  moveTitle,
  removeClips,
  removeTitle,
  setAspect,
  setDissolve,
  setFit,
  setMusic,
  setPhotoDuration,
  setSpeed,
  setVideoRange,
  setVolume,
  splitAt,
  trimEdge,
  trimTitle,
} from "./operations";
import { snap, snapTargets } from "./snapping";
import { buildTimeline } from "./timeline";

const PHOTO = "4f1c2d3e-0000-4000-8000-000000000001";
const VIDEO = "4f1c2d3e-0000-4000-8000-000000000002";

const media = (patch: Partial<MovieMedia> = {}): MovieMedia => ({
  image_hash: "h",
  type: "video",
  duration: 10,
  width: 1920,
  height: 1080,
  has_audio: true,
  playback_type: null,
  thumbnail_version: 1,
  trim_start: null,
  trim_end: null,
  available: true,
  ...patch,
});

function movie() {
  const { document } = appendClips(emptyDocument(), [
    { photoId: VIDEO, media: media({ trim_start: 2, trim_end: 8 }) },
    { photoId: PHOTO, media: media({ type: "image", duration: null }) },
    { photoId: VIDEO, media: media() },
  ]);
  return document;
}

const clipAt = (document: MovieDocument, index: number): MovieClip => {
  const clip = document.clips[index];
  if (clip === undefined) throw new Error(`no clip ${index}`);
  return clip;
};

const valid = (document: MovieDocument) => {
  expect(MovieDocument.safeParse(document).success).toBe(true);
  return document;
};

describe("adding clips", () => {
  it("adds a trimmed video with its trim, a photo for 3 s, unique ids", () => {
    const document = valid(movie());
    expect(clipAt(document, 0)).toMatchObject({ kind: "video", start: 2, end: 8, speed: 1, volume: 1, fit: "fit" });
    expect(clipAt(document, 1)).toMatchObject({ kind: "photo", duration: 3, fit: "fit" });
    expect(new Set(document.clips.map(clip => clip.id)).size).toBe(3);
  });

  it("inserts at an index and stops at 200 clips", () => {
    const { document, ids } = insertClips(movie(), 1, [{ photoId: PHOTO, media: media({ type: "image" }) }]);
    expect(document.clips[1]?.id).toBe(ids[0]);
    const many = Array.from({ length: 205 }, () => ({ photoId: PHOTO, media: media({ type: "image" }) }));
    expect(appendClips(emptyDocument(), many).document.clips).toHaveLength(200);
  });

  it("stops before the movie passes 60 minutes", () => {
    const long = Array.from({ length: 5 }, () => ({ photoId: VIDEO, media: media({ duration: 1000 }) }));
    const { document } = appendClips(emptyDocument(), long);
    expect(document.clips).toHaveLength(3);
    expect(buildTimeline(document).total).toBeLessThanOrEqual(3600);
  });
});

describe("arranging clips", () => {
  it("moves a clip with its titles and removes a clip with them", () => {
    const base = movie();
    const { document: titled, id } = addTitle(base, { text: "Hello", at: 0.5 });
    const second = clipAt(titled, 1).id;
    const moved = moveClip(titled, clipAt(titled, 0).id, 2);
    expect(moved.clips.map(clip => clip.id)).toEqual([second, clipAt(titled, 2).id, clipAt(titled, 0).id]);
    expect(moved.titles[0]?.clip_id).toBe(clipAt(titled, 0).id);
    expect(moveClip(titled, "missing", 0)).toBe(titled);
    const removed = removeClips(titled, [clipAt(titled, 0).id]);
    expect(removed.titles.find(title => title.id === id)).toBeUndefined();
    expect(removeClips(titled, ["missing"])).toBe(titled);
  });
});

describe("trimming", () => {
  it("clamps a video edge to the source and to the 0.1 s minimum", () => {
    const base = movie();
    const id = clipAt(base, 0).id;
    expect(clipAt(trimEdge(base, id, "start", -5, 10), 0)).toMatchObject({ start: 0, end: 8 });
    expect(clipAt(trimEdge(base, id, "start", 99, 10), 0)).toMatchObject({ start: 7.899, end: 8 });
    expect(clipAt(trimEdge(base, id, "end", 99, 10), 0)).toMatchObject({ end: 10 });
    expect(clipAt(trimEdge(base, id, "end", -99, 10), 0)).toMatchObject({ start: 2, end: 2.101 });
    expect(trimEdge(base, id, "end", 0, 10)).toBe(base);
  });

  it("moves an edge by the timeline delta times the speed", () => {
    const base = movie();
    const fast = setSpeed(base, clipAt(base, 0).id, 2);
    const id = clipAt(fast, 0).id;
    expect(clipAt(trimEdge(fast, id, "start", 1, 10), 0)).toMatchObject({ start: 4 });
  });

  it("keeps titles on their picture when the start edge moves", () => {
    const { document } = addTitle(movie(), { text: "x", at: 2 });
    const trimmed = trimEdge(document, clipAt(document, 0).id, "start", 1, 10);
    expect(trimmed.titles[0]?.offset).toBe(1);
  });

  it("changes a photo's duration from either edge within 0.5 to 30 s", () => {
    const base = movie();
    const id = clipAt(base, 1).id;
    expect(clipAt(trimEdge(base, id, "end", 100, null), 1)).toMatchObject({ duration: 30 });
    expect(clipAt(trimEdge(base, id, "start", 2.9, null), 1)).toMatchObject({ duration: 0.5 });
    expect(clipAt(setPhotoDuration(base, id, 0), 1)).toMatchObject({ duration: 0.5 });
  });

  it("sets a video's range within the source", () => {
    const base = movie();
    expect(clipAt(setVideoRange(base, clipAt(base, 0).id, -1, 20, 10), 0)).toMatchObject({ start: 0, end: 10 });
    expect(setVideoRange(base, clipAt(base, 1).id, 0, 1, 10)).toBe(base);
  });
});

describe("splitting", () => {
  it("splits a video at the playhead, the dissolve and later titles go to the second half", () => {
    const plain = movie();
    const base = setDissolve(plain, clipAt(plain, 0).id, 1);
    const id0 = clipAt(base, 0).id;
    const withTitles = addTitle(addTitle(base, { text: "early", at: 0.5 }).document, { text: "late", at: 4 }).document;
    const { document, id } = splitAt(withTitles, 3);
    valid(document);
    expect(clipAt(document, 0)).toMatchObject({ id: id0, start: 2, end: 5, dissolve: 0 });
    expect(clipAt(document, 1)).toMatchObject({ id, start: 5, end: 8, dissolve: 1 });
    expect(document.titles.map(title => [title.text, title.clip_id, title.offset])).toEqual([
      ["early", id0, 0.5],
      ["late", id, 1],
    ]);
  });

  it("does nothing too near an edge", () => {
    const base = movie();
    expect(splitAt(base, 0.05).document).toBe(base);
    expect(splitAt(base, 5.95).document).toBe(base);
    expect(splitAt(emptyDocument(), 1).id).toBeNull();
  });

  it("splits a photo into two durations of at least 0.5 s", () => {
    const base = movie();
    const { document } = splitAt(base, 7);
    expect(clipAt(document, 1)).toMatchObject({ kind: "photo", duration: 1 });
    expect(clipAt(document, 2)).toMatchObject({ kind: "photo", duration: 2 });
    expect(splitAt(base, 6.2).document).toBe(base);
  });
});

describe("clip settings", () => {
  it("sets speed, volume, fit and dissolve within range, nothing on a photo", () => {
    const base = movie();
    const video = clipAt(base, 0).id;
    const photo = clipAt(base, 1).id;
    expect(clipAt(setVolume(base, video, 5), 0)).toMatchObject({ volume: 2 });
    expect(setVolume(base, photo, 1)).toBe(base);
    expect(setSpeed(base, photo, 2)).toBe(base);
    expect(clipAt(setFit(base, photo, "fit"), 1)).toMatchObject({ fit: "fit" });
    expect(clipAt(setDissolve(base, video, 9), 0)).toMatchObject({ dissolve: 2 });
    expect(setAspect(base, "9:16").aspect).toBe("9:16");
    expect(setAspect(base, "16:9")).toBe(base);
  });

  it("refuses a speed that takes the movie past 60 minutes", () => {
    const { document } = appendClips(emptyDocument(), [{ photoId: VIDEO, media: media({ duration: 3000 }) }]);
    expect(setSpeed(document, clipAt(document, 0).id, 0.5)).toBe(document);
  });
});

describe("titles", () => {
  it("places a title shown at the same time as another where that one is not", () => {
    const first = addTitle(movie(), { text: "One", at: 1 }).document;
    const second = addTitle(first, { text: "Two", at: 2 }).document;
    const third = addTitle(second, { text: "Three", at: 2.5 }).document;
    expect(third.titles.map(title => title.position)).toEqual(["center", "bottom", "top"]);
    expect(addTitle(first, { text: "Later", at: 8 }).document.titles[1]?.position).toBe("center");
    expect(addTitle(first, { text: "Asked", at: 2, position: "center" }).document.titles[1]?.position).toBe("center");
  });

  it("adds a title on the clip under the time, edits, moves, trims and removes it", () => {
    const base = movie();
    const { document, id } = addTitle(base, { text: "  Summer  ", at: 6.5 });
    if (id === null) throw new Error("no title");
    expect(document.titles[0]).toMatchObject({ clip_id: clipAt(base, 1).id, offset: 0.5, text: "Summer", duration: 3 });
    expect(addTitle(base, { text: "   ", at: 1 }).id).toBeNull();
    const edited = editTitle(document, id, { text: "Winter", size: "large" });
    expect(edited.titles[0]).toMatchObject({ text: "Winter", size: "large", position: "center" });
    expect(editTitle(document, id, { text: "" })).toBe(document);
    expect(editTitle(document, id, { text: "x".repeat(300) }).titles[0]?.text).toHaveLength(200);
    const moved = moveTitle(document, id, 1);
    expect(moved.titles[0]).toMatchObject({ clip_id: clipAt(base, 0).id, offset: 1 });
    expect(trimTitle(document, id, "end", 100).titles[0]?.duration).toBe(30);
    expect(trimTitle(document, id, "start", 1).titles[0]).toMatchObject({ offset: 1.5, duration: 2 });
    expect(trimTitle(document, id, "start", -9).titles[0]).toMatchObject({ offset: 0, duration: 3.5 });
    expect(removeTitle(document, id).titles).toEqual([]);
    expect(removeTitle(document, "missing")).toBe(document);
  });

  it("stops at 50 titles", () => {
    let document = movie();
    for (let i = 0; i < 55; i++) document = addTitle(document, { text: `t${i}`, at: 1 }).document;
    expect(document.titles).toHaveLength(50);
  });
});

describe("music", () => {
  it("sets, patches and removes music within range", () => {
    const base = movie();
    const withMusic = setMusic(base, { volume: 9 });
    expect(withMusic.music).toEqual({ volume: 2, start: 0, fade_out: true });
    expect(setMusic(withMusic, { volume: 2 })).toBe(withMusic);
    expect(setMusic(withMusic, null).music).toBeNull();
    expect(setMusic(base, null)).toBe(base);
  });
});

describe("snapping", () => {
  it("snaps to the nearest edge, playhead or title within the tolerance", () => {
    const { document } = addTitle(movie(), { text: "x", at: 1 });
    const timeline = buildTimeline(document);
    const targets = snapTargets(timeline, 4.2, { clipIndex: 2 });
    expect(snap(6.04, targets, 0.1)).toEqual({ time: 6, target: { time: 6, kind: "clip" } });
    expect(snap(4.25, targets, 0.1).target?.kind).toBe("playhead");
    expect(snap(1.02, targets, 0.1).target?.kind).toBe("title");
    expect(snap(5, targets, 0.1)).toEqual({ time: 5, target: null });
    expect(targets.some(target => target.time === 19)).toBe(false);
  });
});

describe("every result is a valid document", () => {
  it("holds over a long random walk of operations", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let document = movie();
    for (let step = 0; step < 600; step++) {
      const total = buildTimeline(document).total;
      const clip = document.clips[Math.floor(random() * document.clips.length)];
      const title = document.titles[Math.floor(random() * document.titles.length)];
      const at = random() * (total + 1);
      const value = random() * 40 - 10;
      switch (Math.floor(random() * 14)) {
        case 0:
          document = appendClips(document, [{ photoId: VIDEO, media: media({ duration: random() * 20 }) }]).document;
          break;
        case 1:
          if (clip) document = trimEdge(document, clip.id, random() < 0.5 ? "start" : "end", value, 10);
          break;
        case 2:
          document = splitAt(document, at).document;
          break;
        case 3:
          if (clip) document = setDissolve(document, clip.id, value);
          break;
        case 4:
          if (clip) document = setSpeed(document, clip.id, [0.5, 1, 1.5, 2][Math.floor(random() * 4)] === 2 ? 2 : 1);
          break;
        case 5:
          if (clip) document = setVolume(document, clip.id, value);
          break;
        case 6:
          document = addTitle(document, { text: "T", at, duration: value }).document;
          break;
        case 7:
          if (title) document = moveTitle(document, title.id, at);
          break;
        case 8:
          if (title) document = trimTitle(document, title.id, random() < 0.5 ? "start" : "end", value);
          break;
        case 9:
          if (clip && random() < 0.3) document = removeClips(document, [clip.id]);
          break;
        case 10:
          if (clip) document = moveClip(document, clip.id, value);
          break;
        case 11:
          document = setMusic(document, { volume: value, start: value });
          break;
        case 12:
          if (clip) document = setPhotoDuration(document, clip.id, value);
          break;
        default:
          document = appendClips(document, [{ photoId: PHOTO, media: media({ type: "image" }) }]).document;
      }
      const parsed = MovieDocument.safeParse(document);
      if (!parsed.success) throw new Error(`step ${step}: ${parsed.error.message}`);
      expect(buildTimeline(document).total).toBeLessThanOrEqual(3600);
    }
  });
});
