import { describe, expect, it } from "vitest";
import {
  canRedo,
  canUndo,
  createHistory,
  HISTORY_LIMIT,
  historyReducer,
  type History,
  type HistoryAction,
} from "./history";

type Doc = Readonly<{ n: number }>;
type H = History<Doc, string>;

const run = (history: H, ...actions: HistoryAction<Doc, string>[]) =>
  actions.reduce(historyReducer<Doc, string>, history);
const add = (k: number): HistoryAction<Doc, string> => ({ type: "change", change: d => ({ n: d.n + k }) });
const live = (k: number): HistoryAction<Doc, string> => ({ type: "preview", change: d => ({ n: d.n + k }) });
const start = () => createHistory<Doc, string>({ n: 0 }, "none");

describe("editor history", () => {
  it("records a change as one step and undoes and redoes it with its selection", () => {
    const h = run(start(), { type: "change", change: d => ({ n: d.n + 1 }), selection: "a" }, add(2));
    expect(h.present.document.n).toBe(3);
    const back = run(h, { type: "undo" });
    expect(back.present).toEqual({ document: { n: 1 }, selection: "a" });
    expect(run(back, { type: "redo" }).present.document.n).toBe(3);
    expect(canRedo(back)).toBe(true);
  });

  it("makes a drag one step, each preview computed from the document at its start", () => {
    const h = run(start(), add(1), { type: "begin" }, live(1), live(2), live(3), { type: "end" });
    expect(h.present.document.n).toBe(4);
    expect(h.past).toHaveLength(2);
    expect(run(h, { type: "undo" }).present.document.n).toBe(1);
  });

  it("ends an empty drag without a step", () => {
    const h = run(start(), { type: "begin" }, { type: "end" });
    expect(h.past).toHaveLength(0);
    expect(h.gesture).toBeNull();
  });

  it("drops a drag on cancel and on undo during it", () => {
    const dragging = run(start(), add(1), live(5));
    expect(run(dragging, { type: "cancel" }).present.document.n).toBe(1);
    expect(run(dragging, { type: "undo" }).present.document.n).toBe(1);
    expect(canUndo(dragging)).toBe(true);
    expect(canRedo(dragging)).toBe(false);
  });

  it("ends a drag before a change made at once", () => {
    const h = run(start(), live(2), add(1));
    expect(h.past).toHaveLength(2);
    expect(run(h, { type: "undo" }).present.document.n).toBe(2);
  });

  it("adds no step when the document is the same object", () => {
    const h = run(start(), { type: "change", change: d => d, selection: "x" });
    expect(h.past).toHaveLength(0);
    expect(h.present.selection).toBe("x");
  });

  it("selects without a step and drops the redo branch on a new change", () => {
    const h = run(start(), add(1), { type: "undo" }, { type: "select", selection: "b" }, add(5));
    expect(h.future).toHaveLength(0);
    expect(h.present).toEqual({ document: { n: 5 }, selection: "b" });
  });

  it("keeps at most the limit of steps", () => {
    const many = Array.from({ length: HISTORY_LIMIT + 5 }, () => add(1));
    const h = run(start(), ...many);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(canUndo(createHistory({ n: 0 }, ""))).toBe(false);
  });

  it("resets to a loaded document", () => {
    expect(run(start(), add(1), { type: "reset", document: { n: 9 }, selection: "z" })).toEqual(
      createHistory({ n: 9 }, "z")
    );
  });
});
