import { act, renderHook } from "@testing-library/react-native";
import { useMotionPhoto } from "./useMotionPhoto";

describe("useMotionPhoto", () => {
  it("starts still on every new slide, also when coming back to one that was playing", () => {
    const { result, rerender } = renderHook(({ key }: { key: string }) => useMotionPhoto(key), {
      initialProps: { key: "a" },
    });
    act(() => result.current.toggle());
    expect(result.current.playback).toBe("playing");

    rerender({ key: "b" });
    expect(result.current.playback).toBe("still");
    rerender({ key: "a" });
    expect(result.current.playback).toBe("still");
  });

  it("plays while held and stops on release", () => {
    const { result } = renderHook(() => useMotionPhoto("a"));
    act(() => result.current.hold());
    expect(result.current.playback).toBe("held");
    act(() => result.current.release());
    expect(result.current.playback).toBe("still");
  });

  it("keeps a clip started by the button playing through a hold and its release", () => {
    const { result } = renderHook(() => useMotionPhoto("a"));
    act(() => result.current.toggle());
    act(() => result.current.hold());
    expect(result.current.playback).toBe("playing");
    act(() => result.current.release());
    expect(result.current.playback).toBe("playing");
    act(() => result.current.toggle());
    expect(result.current.playback).toBe("still");
  });
});
