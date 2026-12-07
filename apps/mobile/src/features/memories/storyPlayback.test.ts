import { startStory, storyProgress, storyStep, type StoryPlan, type StoryState } from "./storyPlayback";

const plan: StoryPlan = { kinds: ["photo", "video", "photo"], photoMs: 1000 };

function run(state: StoryState, ...actions: Parameters<typeof storyStep>[1][]): StoryState {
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

  it("waits for a video's length before it counts", () => {
    const video = run(startStory(plan), { type: "next" });
    expect(video.still).toBe(false);
    expect(video.duration).toBeNull();
    expect(run(video, { type: "tick", ms: 5000 }).index).toBe(1);
    const loaded = run(video, { type: "loaded", ms: 3000 }, { type: "tick", ms: 1500 });
    expect(storyProgress(loaded)).toBe(0.5);
    expect(run(loaded, { type: "ended" }).index).toBe(2);
  });

  it("shows a video that cannot play as a still for a photo's time", () => {
    const failed = run(startStory(plan), { type: "next" }, { type: "failed" });
    expect(failed.still).toBe(true);
    expect(failed.duration).toBe(1000);
  });

  it("does not move while held", () => {
    const held = run(startStory(plan), { type: "hold", held: true }, { type: "tick", ms: 5000 });
    expect(held.index).toBe(0);
    expect(held.elapsed).toBe(0);
    expect(run(held, { type: "hold", held: false }, { type: "tick", ms: 1000 }).index).toBe(1);
  });

  it("goes back and restarts the first item", () => {
    const second = run(startStory(plan), { type: "next" });
    expect(run(second, { type: "previous" }).index).toBe(0);
    const first = run(startStory(plan), { type: "tick", ms: 400 }, { type: "previous" });
    expect(first.index).toBe(0);
    expect(first.elapsed).toBe(0);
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
