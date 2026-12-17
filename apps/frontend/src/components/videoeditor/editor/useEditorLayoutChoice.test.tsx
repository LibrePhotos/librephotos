import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { EditorLayout } from "./EditorContext";
import { useEditorLayoutChoice } from "./useEditorLayoutChoice";

type Screen = Readonly<{ width: number; height: number; pointer: "fine" | "coarse" }>;

function matches(query: string, screen: Screen): boolean {
  return query.split(" and ").every(part => {
    const [feature = "", value = ""] = part
      .replace(/[()]/g, "")
      .split(":")
      .map(text => text.trim());
    if (feature === "min-width") return screen.width >= parseFloat(value);
    if (feature === "min-height") return screen.height >= parseFloat(value);
    if (feature === "pointer") return screen.pointer === value;
    return false;
  });
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function layoutOn(screen: Screen): Promise<EditorLayout | null> {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matches(query, screen),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  let seen: EditorLayout | null = null;
  function Probe() {
    seen = useEditorLayoutChoice();
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Probe />));
  await act(async () => root.unmount());
  return seen;
}

describe("useEditorLayoutChoice", () => {
  it("gives the desktop layout to every wide and tall screen, a tablet included", async () => {
    expect(await layoutOn({ width: 1440, height: 900, pointer: "fine" })).toBe("desktop");
    expect(await layoutOn({ width: 1024, height: 768, pointer: "fine" })).toBe("desktop");
    expect(await layoutOn({ width: 844, height: 390, pointer: "coarse" })).toBe("phone");
    expect(await layoutOn({ width: 932, height: 430, pointer: "coarse" })).toBe("phone");
    expect(await layoutOn({ width: 390, height: 844, pointer: "coarse" })).toBe("phone");
    expect(await layoutOn({ width: 1180, height: 820, pointer: "coarse" })).toBe("desktop");
    expect(await layoutOn({ width: 1024, height: 768, pointer: "coarse" })).toBe("desktop");
    expect(await layoutOn({ width: 768, height: 1024, pointer: "coarse" })).toBe("phone");
  });
});
