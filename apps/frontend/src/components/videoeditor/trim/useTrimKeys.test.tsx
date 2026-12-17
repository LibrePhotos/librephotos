import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTrimPlayer } from "../playback/trimPlayer";
import { useTrimKeys } from "./useTrimKeys";

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

async function renderKeys() {
  const player = createTrimPlayer();
  const seek = vi.spyOn(player, "seek");
  const pause = vi.spyOn(player, "pause");
  vi.spyOn(player.time, "get").mockReturnValue(5.5);
  const toStart = vi.fn<() => void>();
  const toEnd = vi.fn<() => void>();
  const noop = () => {};
  function Probe() {
    useTrimKeys({
      player,
      setIn: noop,
      setOut: noop,
      toStart,
      toEnd,
      undo: noop,
      redo: noop,
      save: noop,
      close: noop,
      enabled: true,
    });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(<Probe />);
  });
  const press = (key: string) =>
    act(() => {
      document.documentElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
  return { press, seek, pause, toStart, toEnd, unmount: () => act(() => root.unmount()) };
}

describe("useTrimKeys", () => {
  it("goes back a second with J and to the kept part's ends with Home and End", async () => {
    const keys = await renderKeys();
    keys.press("j");
    expect(keys.pause).toHaveBeenCalled();
    expect(keys.seek).toHaveBeenLastCalledWith(4.5);
    keys.press("Home");
    expect(keys.toStart).toHaveBeenCalledTimes(1);
    keys.press("End");
    expect(keys.toEnd).toHaveBeenCalledTimes(1);
    keys.unmount();
  });
});
