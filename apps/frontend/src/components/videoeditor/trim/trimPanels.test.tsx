import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import { createTrimPlayer } from "../playback/trimPlayer";
import { TrimInspector } from "./TrimInspector";
import { TrimPhonePanel } from "./TrimPhonePanel";

const RANGE = { start: 2, end: 8, exact: false };
let root: Root | null = null;

beforeAll(async () => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  await i18n.changeLanguage("en");
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<MantineProvider env="test">{element}</MantineProvider>);
  });
  return container;
}

async function renderInspector(onStart = vi.fn<(time: number) => void>()) {
  const container = await render(
    <TrimInspector
      range={RANGE}
      duration={15.44}
      keyframe={null}
      kept={6}
      onStart={onStart}
      onEnd={() => {}}
      onExact={() => {}}
      onReset={() => {}}
      changed
    />
  );
  return { container, onStart };
}

function type(input: HTMLInputElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}

describe("TrimInspector", () => {
  it("writes the whole length with the same precision as Keep", async () => {
    const { container } = await renderInspector();
    expect(container.textContent).toContain("of 0:15.4");
  });

  it("keeps In and marks the field when the typed In lies past Out", async () => {
    const { container, onStart } = await renderInspector();
    const field = container.querySelector<HTMLInputElement>('input[aria-label="In"]');
    if (field === null) throw new Error("no In field");
    await act(async () => type(field, "9:99"));
    expect(onStart).not.toHaveBeenCalled();
    expect(field.value).toBe("0:02.00");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    await act(async () => type(field, "0:03"));
    expect(onStart).toHaveBeenCalledWith(3);
    expect(field.getAttribute("aria-invalid")).toBeNull();
  });
});

describe("TrimPhonePanel", () => {
  const panel = (sound: boolean) => (
    <TrimPhonePanel
      player={createTrimPlayer()}
      playing={false}
      muted={false}
      sound={sound}
      onMute={() => {}}
      range={RANGE}
      keyframe={null}
      kept={6}
      duration={15.44}
      onExact={() => {}}
      canUndo={false}
      canRedo={false}
      onUndo={() => {}}
      onRedo={() => {}}
      timeline={null}
    />
  );

  it("has no speaker button for a video without sound", async () => {
    const container = await render(panel(false));
    expect(container.querySelector('[aria-label="Mute"]')).toBeNull();
  });

  it("has a speaker button for a video with sound", async () => {
    const container = await render(panel(true));
    expect(container.querySelector('[aria-label="Mute"]')).not.toBeNull();
  });
});
