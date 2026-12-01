import { describe, expect, it, onTestFinished } from "vitest";
import { uploadItem } from "./uploadItem.test-utils";
import { askBeforeLeavingWhileUploading, createQueueStore } from "./uploadQueueStore";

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
