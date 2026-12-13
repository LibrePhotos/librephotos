import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ ask: null as ((close: () => void) => void) | null }));
vi.mock("../platform", () => ({
  onWindowClose: (ask: (close: () => void) => void) => {
    platform.ask = ask;
    return () => (platform.ask = null);
  },
}));

const { leaveEditor, useEditorLeaveGuard } = await import("./leaveGuard");

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const closed = vi.fn();
let asking: string | null = null;
let root: Root;

function Editor({ dirty }: { dirty: boolean }) {
  asking = useEditorLeaveGuard(dirty, closed).question;
  return null;
}

const show = (dirty: boolean) => act(() => root.render(createElement(Editor, { dirty })));

const stopped = (event: Event): boolean => {
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
const press = (key: string, held: KeyboardEventInit = {}) => stopped(new KeyboardEvent("keydown", { key, cancelable: true, ...held }));
const unload = () => stopped(new Event("beforeunload", { cancelable: true }));

beforeEach(() => {
  closed.mockClear();
  root = createRoot(document.createElement("div"));
});
afterEach(() => act(() => root.unmount()));

describe("leaving an open edit", () => {
  it("is asked about before the window closes or another photo opens, only with changes", () => {
    const then = vi.fn();
    show(true);
    expect(platform.ask).not.toBeNull();
    act(() => leaveEditor(then));
    expect(asking).toBe("close");
    expect(then).not.toHaveBeenCalled();
    show(false);
    expect(platform.ask).toBeNull();
    act(() => leaveEditor(then));
    expect(closed).toHaveBeenCalledOnce();
    expect(then).toHaveBeenCalledOnce();
  });

  it("never happens by loading the app again", () => {
    show(false);
    expect([press("F5"), press("r", { ctrlKey: true }), press("R", { metaKey: true, shiftKey: true })]).toEqual([true, true, true]);
    expect([press("r"), press("z", { ctrlKey: true }), press("r", { ctrlKey: true, altKey: true })]).toEqual([false, false, false]);
    expect(unload()).toBe(false);
    show(true);
    expect(unload()).toBe(true);
    act(() => root.render(null));
    expect([press("F5"), unload()]).toEqual([false, false]);
  });
});
