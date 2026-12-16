import type { SiteModelDownload } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NaturePackRow } from "./NaturePackRow";
import type { SiteFeatureState } from "./siteFeatures";

const mocks = vi.hoisted(() => ({
  remove: vi.fn<(input: undefined, options?: { onSettled?: () => void }) => void>(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a href="/admin/job/1">{children}</a>,
}));
vi.mock("../../api_client/settings/hooks", () => ({
  useRemoveNaturePackMutation: () => ({ mutate: mocks.remove, isPending: false }),
}));

const absent: SiteFeatureState = { enabled: false, locked: false, model_ready: false, download_size: 309_117_964 };

beforeAll(() => {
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
});

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let change: ReturnType<typeof vi.fn<(enabled: boolean) => void>>;

beforeEach(() => {
  mocks.remove.mockReset();
  change = vi.fn<(enabled: boolean) => void>();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(state: SiteFeatureState, download: SiteModelDownload | null = null, pending?: boolean) {
  act(() =>
    root.render(
      <MantineProvider env="test">
        <NaturePackRow state={state} pending={pending} download={download} onChange={change} />
      </MantineProvider>
    )
  );
}

function button(text: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find(item => item.textContent?.includes(text));
  if (!found) throw new Error(`no button ${text}`);
  return found;
}

async function openMenu() {
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[aria-label="sitesettings.naturepack_menu"]')?.click();
  });
}

function menuItem(text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    item => item.textContent === text
  );
  if (!found) throw new Error(`no menu item ${text}: ${document.body.innerHTML.slice(0, 2000)}`);
  return found;
}

describe("NaturePackRow", () => {
  it("offers the download with its size and turns the pack on", () => {
    render(absent);
    expect(container.textContent).toContain("sitesettings.naturepack");
    act(() => button("309 MB").click());
    expect(change).toHaveBeenCalledWith(true);
  });

  it("turns a pack that is still on disk back on without a size", () => {
    render({ ...absent, model_ready: true });
    act(() => button("sitesettings.naturepack_on").click());
    expect(change).toHaveBeenCalledWith(true);
  });

  it("follows the download once it is on", () => {
    render({ ...absent, enabled: true }, { id: 7, status: "running", progress_current: 1, progress_target: 4 });
    expect(container.textContent).toContain("sitesettings.feature_model_downloading");
  });

  it("says installed, and turns off or removes from its menu", async () => {
    render({ ...absent, enabled: true, model_ready: true });
    expect(container.textContent).toContain("sitesettings.naturepack_installed");
    await openMenu();
    act(() => menuItem("sitesettings.naturepack_off").click());
    expect(change).toHaveBeenCalledWith(false);
  });

  it("asks before it removes the pack", async () => {
    render({ ...absent, enabled: true, model_ready: true });
    await openMenu();
    act(() => menuItem("sitesettings.naturepack_remove").click());
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(document.body.textContent).toContain("sitesettings.naturepack_removetitle");
    expect(mocks.remove).not.toHaveBeenCalled();
    const confirm = [...document.querySelectorAll("button")].filter(item =>
      item.textContent?.includes("sitesettings.naturepack_remove")
    );
    act(() => confirm.at(-1)?.click());
    expect(mocks.remove).toHaveBeenCalled();
  });

  it("shows the lock when the server environment turned it off", () => {
    render({ ...absent, locked: true });
    expect(container.textContent).toContain("sitesettings.feature_locked");
    expect(container.querySelector("button")).toBeNull();
  });
});
