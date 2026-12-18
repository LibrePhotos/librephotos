import type { MovieClip, MovieDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { buildTimeline } from "../document/timeline";
import { createClock } from "./clock";
import { musicAt, planAt } from "./plan";
import { assignSlots } from "./pool";
import { createStore } from "./store";

const photo = (id: string, duration: number, dissolve = 0): MovieClip => ({
  id,
  photo_id: "4f1c2d3e-0000-4000-8000-000000000001",
  kind: "photo",
  duration,
  fit: "fill",
  dissolve,
});

const doc = (clips: MovieClip[]): MovieDocument => ({ version: 1, aspect: "1:1", clips, titles: [], music: null });

describe("plan", () => {
  it("lists the layers on screen and up to two clips that start within the lookahead", () => {
    const document = doc([photo("a", 2, 1), photo("b", 2), photo("c", 2), photo("d", 10), photo("e", 2)]);
    const timeline = buildTimeline(document);
    const plan = planAt(document, timeline, 1.5);
    expect(plan.layers.map(layer => [layer.clip.id, layer.opacity])).toEqual([
      ["a", 1],
      ["b", 0.5],
    ]);
    expect(plan.upcoming.map(clip => clip.id)).toEqual(["c", "d"]);
    expect(planAt(document, timeline, 4).upcoming.map(clip => clip.id)).toEqual(["d"]);
  });

  it("shows only the trimmed clip at its edges when a dissolve overlaps them", () => {
    const document = doc([photo("a", 4, 1), photo("b", 4, 1), photo("c", 4)]);
    const timeline = buildTimeline(document);
    const start = timeline.begins[1] ?? 0;
    const atStart = planAt(document, timeline, start, "b");
    expect(atStart.layers.map(layer => [layer.clip.id, layer.opacity, layer.local])).toEqual([["b", 1, 0]]);
    const end = start + (timeline.lengths[1] ?? 0) - 1 / 30;
    const atEnd = planAt(document, timeline, end, "b");
    expect(atEnd.layers.map(layer => [layer.clip.id, layer.opacity])).toEqual([["b", 1]]);
    expect(atEnd.layers[0]?.local).toBeCloseTo(4 - 1 / 30, 5);
    expect(planAt(document, timeline, end).layers.map(layer => layer.clip.id)).toEqual(["b", "c"]);
  });

  it("fades the music over the last two seconds", () => {
    expect(musicAt({ volume: 1, start: 5, fade_out: true }, 10, 9)).toEqual({ time: 14, gain: 0.5 });
    expect(musicAt({ volume: 1, start: 5, fade_out: false }, 10, 9)).toEqual({ time: 14, gain: 1 });
    expect(musicAt({ volume: 1, start: 0, fade_out: true }, 10, 10)).toBeNull();
  });
});

describe("slots", () => {
  it("keeps a clip in its slot and fills free slots in order", () => {
    const first = assignSlots(new Map(), ["a", "b"], 3);
    expect([...first]).toEqual([
      [0, "a"],
      [1, "b"],
    ]);
    const second = assignSlots(first, ["b", "c", "d", "e"], 3);
    expect([...second].sort()).toEqual([
      [0, "c"],
      [1, "b"],
      [2, "d"],
    ]);
  });
});

describe("clock", () => {
  it("runs, holds and stops on the injected time", () => {
    let now = 0;
    const clock = createClock(() => now);
    clock.start();
    now = 1000;
    expect(clock.time()).toBe(1);
    clock.hold(true);
    now = 3000;
    expect(clock.time()).toBe(1);
    clock.hold(false);
    now = 3500;
    expect(clock.time()).toBe(1.5);
    clock.stop();
    now = 9000;
    expect(clock.time()).toBe(1.5);
    clock.set(4);
    expect(clock.running()).toBe(false);
    expect(clock.time()).toBe(4);
  });
});

describe("store", () => {
  it("notifies only on a change", () => {
    const store = createStore(1);
    let calls = 0;
    const stop = store.subscribe(() => (calls += 1));
    store.set(1);
    store.set(2);
    stop();
    store.set(3);
    expect(calls).toBe(1);
    expect(store.get()).toBe(3);
  });
});
