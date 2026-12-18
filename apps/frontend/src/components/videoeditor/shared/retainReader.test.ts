import { afterEach, describe, expect, it, vi } from "vitest";
import { retainSharedMediaReader, sharedMediaReader } from "./mediaReader";

afterEach(() => {
  vi.useRealTimers();
});

describe("shared media reader", () => {
  it("is released a moment after its last holder leaves, and kept when another comes back", () => {
    vi.useFakeTimers();
    const releaseEditor = retainSharedMediaReader();
    const reader = sharedMediaReader();
    const dispose = vi.spyOn(reader, "dispose");
    const releaseStrip = retainSharedMediaReader();
    releaseEditor();
    releaseStrip();
    const again = retainSharedMediaReader();
    vi.advanceTimersByTime(5000);
    expect(dispose).not.toHaveBeenCalled();
    expect(sharedMediaReader()).toBe(reader);
    again();
    again();
    vi.advanceTimersByTime(5000);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(sharedMediaReader()).not.toBe(reader);
  });
});
