import type { PhotoBookDocument } from "@librephotos/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHistory, historyReducer, type History, type HistoryAction } from "../../videoeditor/history/history";
import { emptyDocument } from "../document/pages";
import { createDrafts } from "../workspace/drafts";
import { liveRun } from "./liveRun";

type BookHistory = History<PhotoBookDocument, null>;

function harness() {
  let history: BookHistory = createHistory(emptyDocument("square-30"), null);
  const dispatch = (action: HistoryAction<PhotoBookDocument, null>) => {
    history = historyReducer(history, action);
  };
  const events = document.body;
  const drafts = createDrafts();
  const commands = {
    begin: () => dispatch({ type: "begin" }),
    preview: (change: (document: PhotoBookDocument) => PhotoBookDocument) => dispatch({ type: "preview", change }),
    end: () => dispatch({ type: "end" }),
    cancel: () => dispatch({ type: "cancel" }),
  };
  const run = liveRun(commands, { idleMs: 700, register: drafts.register, events });
  const margin = (value: number) => (document: PhotoBookDocument) => ({ ...document, margin: value });
  const gap = (value: number) => (document: PhotoBookDocument) => ({ ...document, gap: value });
  const drag = (key: string, values: readonly number[], change: typeof margin) => {
    values.forEach(value => run.live(key, change(value)));
    run.commit();
  };
  return { run, margin, gap, drag, events, drafts, commands, dispatch, history: () => history };
}

describe("slider runs", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("makes a run of arrow keys one undo step", () => {
    const { run, margin, history } = harness();
    for (let value = 13; value <= 24; value += 1) {
      run.live("margin", margin(value));
      run.commit();
      vi.advanceTimersByTime(100);
    }
    expect(history().past).toHaveLength(0);
    vi.advanceTimersByTime(700);
    expect(history().past).toHaveLength(1);
    expect(history().present.document.margin).toBe(24);
    expect(history().past[0]?.document.margin).toBe(12);
  });

  it("starts a new step after a pause", () => {
    const { run, margin, history } = harness();
    run.live("margin", margin(14));
    run.commit();
    vi.advanceTimersByTime(800);
    run.live("margin", margin(16));
    run.commit();
    run.flush();
    expect(history().past).toHaveLength(2);
  });

  it("cancel drops the open run", () => {
    const { run, margin, history } = harness();
    run.live("margin", margin(20));
    run.cancel();
    vi.advanceTimersByTime(800);
    expect(history().past).toHaveLength(0);
    expect(history().present.document.margin).toBe(12);
  });

  it("keeps the first slider when a second one moves within the pause", () => {
    const { drag, margin, gap, history } = harness();
    drag("margin", [14, 17, 20], margin);
    vi.advanceTimersByTime(100);
    drag("gap", [6, 9], gap);
    vi.advanceTimersByTime(800);
    expect(history().present.document.margin).toBe(20);
    expect(history().present.document.gap).toBe(9);
    expect(history().past).toHaveLength(2);
    expect(history().gesture).toBeNull();
  });

  it("settles before a pointer press elsewhere begins another change", () => {
    const { drag, margin, events, dispatch, history } = harness();
    drag("margin", [20], margin);
    vi.advanceTimersByTime(100);
    events.dispatchEvent(new Event("pointerdown"));
    dispatch({ type: "begin" });
    dispatch({ type: "preview", change: document => ({ ...document, gap: 7 }) });
    dispatch({ type: "end" });
    vi.advanceTimersByTime(800);
    expect(history().present.document.margin).toBe(20);
    expect(history().present.document.gap).toBe(7);
    expect(history().past).toHaveLength(2);
  });

  it("goes on with arrow keys on the same slider and settles on any other key", () => {
    const { drag, margin, events, history } = harness();
    drag("margin", [13], margin);
    events.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(history().gesture).not.toBeNull();
    events.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    expect(history().gesture).toBeNull();
    expect(history().present.document.margin).toBe(13);
  });

  it("is an open draft, so leaving within the pause keeps the change", () => {
    const { drag, margin, drafts, history } = harness();
    drag("margin", [20], margin);
    expect(drafts.dirty()).toBe(true);
    drafts.settle();
    expect(history().gesture).toBeNull();
    expect(history().present.document.margin).toBe(20);
    expect(drafts.dirty()).toBe(false);
    vi.advanceTimersByTime(800);
    expect(history().past).toHaveLength(1);
  });

  it("registers again for the next run after a settle", () => {
    const { drag, margin, drafts } = harness();
    drag("margin", [20], margin);
    drafts.settle();
    drag("margin", [22], margin);
    expect(drafts.dirty()).toBe(true);
  });
});
