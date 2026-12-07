import {
  startStory,
  storyPaused,
  storyProgress,
  storyStep,
  type StoryAction,
  type StoryPlan,
  type StoryState,
} from "./storyPlayback";

const plan: StoryPlan = { kinds: ["photo", "video", "photo"], photoMs: 1000 };

function run(state: StoryState, ...actions: StoryAction[]): StoryState {
  return actions.reduce((current, action) => storyStep(current, action, plan), state);
}

describe("storyStep", () => {
  it("advances a photo when its time is up", () => {
    const start = startStory(plan);
    const half = run(start, { type: "tick", ms: 500 });
    expect(half.index).toBe(0);
    expect(storyProgress(half)).toBe(0.5);
    const after = run(half, { type: "tick", ms: 500 });
    expect(after.index).toBe(1);
    expect(after.elapsed).toBe(0);
  });

  it("drives a video by its own position and moves on only when it ends", () => {
    const video = run(startStory(plan), { type: "next" });
    expect(video.still).toBe(false);
    expect(video.duration).toBeNull();
    const ticked = run(video, { type: "tick", ms: 60_000 });
    expect(ticked).toEqual(video);

    const half = run(video, { type: "position", play: video.play, ms: 1500, duration: 3000 });
    expect(storyProgress(half)).toBe(0.5);
    const atEnd = run(half, { type: "position", play: video.play, ms: 3000, duration: 3000 });
    expect(atEnd.index).toBe(1);
    expect(storyProgress(atEnd)).toBe(1);
    expect(run(atEnd, { type: "ended", play: video.play }).index).toBe(2);
  });

  it("keeps a known length when a position comes without one", () => {
    const video = run(startStory(plan), { type: "next" });
    const known = run(video, { type: "position", play: video.play, ms: 0, duration: 4000 });
    const later = run(known, { type: "position", play: video.play, ms: 1000, duration: 0 });
    expect(later.duration).toBe(4000);
    expect(storyProgress(later)).toBe(0.25);
  });

  it("ignores an end, a failure or a position of an item no longer shown", () => {
    const video = run(startStory(plan), { type: "next" });
    const stale = video.play;
    const moved = run(video, { type: "next" });
    expect(run(moved, { type: "ended", play: stale })).toEqual(moved);
    expect(run(moved, { type: "failed", play: stale })).toEqual(moved);
    expect(run(moved, { type: "position", play: stale, ms: 10, duration: 20 })).toEqual(moved);

    const back = run(moved, { type: "previous" });
    expect(back.index).toBe(1);
    expect(run(back, { type: "ended", play: stale })).toEqual(back);
  });

  it("restarts the item, with a new play, when going back on the first one", () => {
    const first = run(startStory({ kinds: ["video", "photo"], photoMs: 1000 }), {
      type: "position",
      play: 0,
      ms: 2000,
      duration: 5000,
    });
    const restarted = storyStep(first, { type: "previous" }, { kinds: ["video", "photo"], photoMs: 1000 });
    expect(restarted.index).toBe(0);
    expect(restarted.elapsed).toBe(0);
    expect(restarted.play).not.toBe(first.play);
  });

  it("shows a video that cannot play as a still for a photo's time", () => {
    const video = run(startStory(plan), { type: "next" });
    const failed = run(video, { type: "failed", play: video.play });
    expect(failed.still).toBe(true);
    expect(failed.duration).toBe(1000);
    expect(run(failed, { type: "tick", ms: 1000 }).index).toBe(2);
  });

  it("does not move while held or while the app is in the background", () => {
    const held = run(startStory(plan), { type: "hold", held: true }, { type: "tick", ms: 5000 });
    expect(held.index).toBe(0);
    expect(storyPaused(held)).toBe(true);
    const away = run(held, { type: "away", away: true }, { type: "hold", held: false }, { type: "tick", ms: 5000 });
    expect(away.index).toBe(0);
    expect(storyPaused(away)).toBe(true);
    expect(run(away, { type: "away", away: false }, { type: "tick", ms: 1000 }).index).toBe(1);
  });

  it("finishes after the last item", () => {
    const end = run(startStory(plan), { type: "next" }, { type: "next" }, { type: "next" });
    expect(end.finished).toBe(true);
    expect(run(end, { type: "previous" }).finished).toBe(true);
  });

  it("is finished at once without items", () => {
    expect(startStory({ kinds: [], photoMs: 1000 }).finished).toBe(true);
  });
});
