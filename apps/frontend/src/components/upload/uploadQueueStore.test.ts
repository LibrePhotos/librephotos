import { describe, expect, it, onTestFinished } from "vitest";
import { uploadItem } from "./uploadItem.test-utils";
import { askBeforeLeavingWhileUploading, createQueueStore, fenceFor } from "./uploadQueueStore";

const leavePage = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("askBeforeLeavingWhileUploading", () => {
  it("asks before the tab closes while the queue runs, whatever is mounted, and not once it drained", () => {
    const store = createQueueStore();
    onTestFinished(askBeforeLeavingWhileUploading(store));
    expect(leavePage()).toBe(false);

    store.dispatch({ type: "added", items: [uploadItem("a", "pending")] });
    store.dispatch({ type: "runStarted" });
    expect(leavePage()).toBe(true);

    store.dispatch({ type: "cancel" });
    expect(leavePage()).toBe(true);

    store.dispatch({ type: "runEnded" });
    expect(leavePage()).toBe(false);
  });

  it("asks at once for a queue that already runs, and stops asking when undone", () => {
    const store = createQueueStore({ items: [uploadItem("a", "uploading")], run: "uploading" });
    const undo = askBeforeLeavingWhileUploading(store);
    expect(leavePage()).toBe(true);

    undo();
    expect(leavePage()).toBe(false);
  });
});

describe("endSession", () => {
  it("empties a running queue and fences the worker of the session that ended", () => {
    const store = createQueueStore({ items: [uploadItem("a", "uploading")], run: "uploading" });
    const fence = fenceFor(store);
    expect(fence.cancelled()).toBe(false);

    store.endSession();

    expect(store.get()).toEqual({ items: [], run: "idle" });
    expect(fence.live()).toBe(false);
    expect(fence.cancelled()).toBe(true);
    fence.send({ type: "added", items: [uploadItem("late", "pending")] });
    expect(store.get().items).toEqual([]);

    const next = fenceFor(store);
    next.send({ type: "added", items: [uploadItem("b", "pending")] });
    expect(store.get().items.map(item => item.id)).toEqual(["b"]);
  });
});
