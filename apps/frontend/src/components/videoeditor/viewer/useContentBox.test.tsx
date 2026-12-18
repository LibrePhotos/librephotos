import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useContentBox } from "./useContentBox";

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useContentBox", () => {
  it("measures the box inside the padding", async () => {
    const observers: Array<(entries: Array<{ contentRect: { width: number; height: number } }>) => void> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: (entries: Array<{ contentRect: { width: number; height: number } }>) => void) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      }
    );
    const seen = { width: -1, height: -1 };
    function Probe() {
      const area = useRef<HTMLDivElement>(null);
      const size = useContentBox(area);
      seen.width = size.width;
      seen.height = size.height;
      return <div ref={area} style={{ padding: 16 }} />;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<Probe />));
    await act(async () => observers[0]?.([{ contentRect: { width: 792, height: 431 } }]));
    expect(seen).toEqual({ width: 792, height: 431 });
    await act(async () => root.unmount());
  });
});
