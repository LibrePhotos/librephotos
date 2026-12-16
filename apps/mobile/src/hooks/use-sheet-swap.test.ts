import { renderHook } from "@testing-library/react-native";
import { SHEET_SWAP_MS, useSheetSwap } from "./use-sheet-swap";

describe("useSheetSwap", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("opens the next sheet once the menu is gone", () => {
    const next = jest.fn();
    const { result } = renderHook(() => useSheetSwap());
    result.current(next);
    jest.advanceTimersByTime(SHEET_SWAP_MS - 1);
    expect(next).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("opens only the last sheet asked for", () => {
    const first = jest.fn();
    const second = jest.fn();
    const { result } = renderHook(() => useSheetSwap());
    result.current(first);
    result.current(second);
    jest.advanceTimersByTime(SHEET_SWAP_MS);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("opens nothing after the screen is gone", () => {
    const next = jest.fn();
    const { result, unmount } = renderHook(() => useSheetSwap());
    result.current(next);
    unmount();
    jest.advanceTimersByTime(SHEET_SWAP_MS);
    expect(next).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });
});
