import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chipState, ResolutionChip, type ChipState } from "./ResolutionChip";
import { ZoomStepContext, type ZoomStep } from "./zoomStep";

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no matchMedia, MantineProvider needs it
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
});

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

async function render(state: ChipState | null, visible = true, edited = false, stepZoom: ZoomStep | null = null) {
  await act(async () => {
    root.render(
      <MantineProvider env="test">
        <ZoomStepContext value={stepZoom}>
          <ResolutionChip
            state={state}
            scale={visible ? 2 : 1}
            onRetry={() => {}}
            edited={edited}
            downloadUrl={edited ? null : "/media/photos/abc"}
          />
        </ZoomStepContext>
      </MantineProvider>
    );
  });
}

function button(label: string): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
}

async function openWhy() {
  await act(async () => button("lightbox.original.why")?.click());
}

/** The chip's words (Mantine adds style tags beside them). */
function chipText(): string | null {
  const chip = container.querySelector('[role="status"]');
  return chip ? [...chip.querySelectorAll("p")].map(p => p.textContent).join(" ") : null;
}

describe("ResolutionChip", () => {
  it("names the size for two seconds, then just says Original, also on the next zoom", async () => {
    const shown: ChipState = { kind: "original", size: { width: 6000, height: 4000 } };
    await render(shown);
    expect(chipText()).toBe("lightbox.original.shownsize");

    await act(async () => vi.advanceTimersByTime(2000));
    expect(chipText()).toBe("lightbox.original.shown");

    await render(shown, false);
    expect(chipText()).toBeNull();
    await render(shown);
    expect(chipText()).toBe("lightbox.original.shown");
  });

  it("says Edited, not Original, for the full-size picture of an edited photo", async () => {
    await render({ kind: "original", size: { width: 3000, height: 2000 } }, true, true);
    expect(chipText()).toBe("lightbox.original.edited.shownsize");
    await act(async () => vi.advanceTimersByTime(2000));
    expect(chipText()).toBe("lightbox.original.edited.shown");
    await render({ kind: "loading" }, true, true);
    expect(chipText()).toBe("lightbox.original.edited.loading");
  });

  it("says Preview and keeps the reason and the original's link behind Why", async () => {
    await render({ kind: "preview", reason: "raw" });
    expect(chipText()).toBe("lightbox.original.preview");
    expect(document.body.textContent).not.toContain("lightbox.original.reason.raw");
    await openWhy();
    expect(document.body.textContent).toContain("lightbox.original.reason.raw");
    expect(document.querySelector("a[download]")?.getAttribute("href")).toBe("/media/photos/abc");
  });

  it("has no link to the original for an edited photo", async () => {
    await render({ kind: "preview", reason: "rendering" }, true, true);
    await openWhy();
    expect(document.body.textContent).toContain("lightbox.original.reason.rendering");
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it.each(["driveaway", "anotherdrive"] as const)("asks for the drive with the original (%s)", async kind => {
    await render({ kind });
    expect(chipText()).toBe("lightbox.original.failed");
    await openWhy();
    expect(document.body.textContent).toContain(`lightbox.original.${kind}`);
    expect(container.querySelector("[role=status] button:not([aria-label])")?.textContent).toBe(
      "lightbox.original.retry"
    );
  });

  it("zooms in and out from the bar, and shows the zoom in percent", async () => {
    const stepZoom = vi.fn<ZoomStep>();
    await render({ kind: "original", size: null }, true, false, stepZoom);
    expect(container.textContent).toContain("lightbox.controls.zoompercent");
    await act(async () => button("lightbox.controls.zoomin")?.click());
    await act(async () => button("lightbox.controls.zoomout")?.click());
    expect(stepZoom.mock.calls).toEqual([[1], [-1]]);
  });

  it("shows only the zoom steps when there is nothing to say about the original", async () => {
    await render(null, true, false, () => {});
    expect(chipText()).toBeNull();
    expect(button("lightbox.controls.zoomin")).not.toBeNull();
  });

  it("shows nothing without a zoom or a word about the original", async () => {
    await render(null);
    expect(container.querySelector("[data-own-gesture]")).toBeNull();
    await render({ kind: "loading" }, false, false, () => {});
    expect(container.querySelector("[data-own-gesture]")).toBeNull();
  });

  it("says Original without a size it does not know", async () => {
    await render({ kind: "original", size: null });
    expect(chipText()).toBe("lightbox.original.shown");
  });
});

describe("chipState", () => {
  const idle = { status: "idle" as const, size: null };

  it("has no chip without a plan", () => {
    expect(chipState({ kind: "none" }, idle)).toBeNull();
  });

  it("follows the original's load", () => {
    expect(chipState({ kind: "load" }, idle)).toEqual({ kind: "loading" });
    expect(chipState({ kind: "load" }, { status: "loading", size: null })).toEqual({ kind: "loading" });
    expect(chipState({ kind: "load" }, { status: "failed", size: null })).toEqual({ kind: "failed" });
    expect(chipState({ kind: "load" }, { status: "driveaway", size: null })).toEqual({ kind: "driveaway" });
    expect(chipState({ kind: "load" }, { status: "loaded", size: { width: 2, height: 1 } })).toEqual({
      kind: "original",
      size: { width: 2, height: 1 },
    });
  });

  it("passes a preview and an already-shown original through", () => {
    expect(chipState({ kind: "preview", reason: "raw" }, idle)).toEqual({ kind: "preview", reason: "raw" });
    expect(chipState({ kind: "original", size: null }, idle)).toEqual({ kind: "original", size: null });
  });
});
