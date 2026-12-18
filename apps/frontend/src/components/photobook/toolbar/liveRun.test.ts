import type { PhotoBookDocument } from "@librephotos/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHistory, historyReducer, type History, type HistoryAction } from "../../videoeditor/history/history";
import { emptyDocument } from "../document/pages";
import { liveRun } from "./liveRun";

type BookHistory = History<PhotoBookDocument, null>;

function harness() {
  let history: BookHistory = createHistory(emptyDocument("square-30"), null);
  const dispatch = (action: HistoryAction<PhotoBookDocument, null>) => {
    history = historyReducer(history, action);
  };
  const run = liveRun(
    {
      begin: () => dispatch({ type: "begin" }),
      preview: change => dispatch({ type: "preview", change }),
      end: () => dispatch({ type: "end" }),
      cancel: () => dispatch({ type: "cancel" }),
    },
    500
  );
  const margin = (value: number) => (document: PhotoBookDocument) => ({ ...document, margin: value });
  return { run, margin, history: () => history };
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
      run.live(margin(value));
      run.commit();
      vi.advanceTimersByTime(100);
    }
    expect(history().past).toHaveLength(0);
    vi.advanceTimersByTime(500);
    expect(history().past).toHaveLength(1);
    expect(history().present.document.margin).toBe(24);
    expect(history().past[0]?.document.margin).toBe(12);
  });

  it("starts a new step after a pause", () => {
    const { run, margin, history } = harness();
    run.live(margin(14));
    run.commit();
    vi.advanceTimersByTime(600);
    run.live(margin(16));
    run.commit();
    run.flush();
    expect(history().past).toHaveLength(2);
  });

  it("cancel drops the open run", () => {
    const { run, margin, history } = harness();
    run.live(margin(20));
    run.cancel();
    vi.advanceTimersByTime(600);
    expect(history().past).toHaveLength(0);
    expect(history().present.document.margin).toBe(12);
  });
});
