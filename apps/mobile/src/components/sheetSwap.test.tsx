import { act, renderHook } from "@testing-library/react-native";
import { SHEET_SWAP_MS, useSheetSwap } from "./sheetSwap";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("useSheetSwap", () => {
  it("runs the next sheet after the swap delay", () => {
    const run = jest.fn();
    const { result } = renderHook(() => useSheetSwap());
    act(() => result.current(run));
    act(() => jest.advanceTimersByTime(SHEET_SWAP_MS - 1));
    expect(run).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("clears a pending swap on unmount", () => {
    const run = jest.fn();
    const { result, unmount } = renderHook(() => useSheetSwap());
    act(() => result.current(run));
    expect(jest.getTimerCount()).toBe(1);
    unmount();
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(SHEET_SWAP_MS * 2);
    expect(run).not.toHaveBeenCalled();
  });

  it("drops the pending swap when a new one starts", () => {
    const first = jest.fn();
    const second = jest.fn();
    const { result } = renderHook(() => useSheetSwap());
    act(() => result.current(first));
    act(() => result.current(second));
    expect(jest.getTimerCount()).toBe(1);
    act(() => jest.advanceTimersByTime(SHEET_SWAP_MS));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
