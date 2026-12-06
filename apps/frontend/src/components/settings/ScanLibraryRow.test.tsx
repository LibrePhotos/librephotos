import { MantineProvider } from "@mantine/core";
import { DateTime } from "luxon";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { parseInstant } from "../../util/dateUtils";
import { setUpMantineDom } from "../modals/confirmModal.test-utils";
import type { LibraryWatch } from "../preparation/useLibraryWatch";
import { ScanLibraryRow } from "./ScanLibraryRow";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="/admin">{children}</a>,
}));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: { is_superuser: false } }),
}));

let container: HTMLElement;
let root: Root;
const scan = vi.fn<() => void>();

async function render(watch: LibraryWatch | undefined) {
  await act(async () => {
    root.render(
      <MantineProvider env="test">
        <ScanLibraryRow scanBlocked={false} watch={watch} onScan={scan} onRescan={() => {}} />
      </MantineProvider>
    );
  });
}

function scanButton(): HTMLButtonElement | undefined {
  return [...container.querySelectorAll("button")].find(button => button.textContent !== "");
}

describe("ScanLibraryRow", () => {
  beforeAll(async () => {
    setUpMantineDom();
    await i18n.changeLanguage("en");
  });

  beforeEach(() => {
    scan.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("asks for a scan while nothing watches the folders", async () => {
    await render(undefined);

    expect(container.textContent).toContain("Scan for new files on your library");
    expect(scanButton()?.textContent).toBe("Scan");
  });

  it("says new photos appear by themselves, and keeps a way to look now", async () => {
    await render({ on: true, network: false, limited: false, looked_at: null });

    expect(container.textContent).toContain("New and changed photos in your folders appear by themselves.");
    expect(container.textContent).not.toContain("network drive");
    expect(container.textContent).not.toContain("once an hour");
    expect(container.textContent).not.toContain("last looked");
    const button = scanButton();
    expect(button?.textContent).toBe("Look for new photos now");
    await act(async () => button?.click());
    expect(scan).toHaveBeenCalledOnce();
  });

  it("says how often a network drive is looked at, and when the watch last looked by itself", async () => {
    const lookedAt = "2026-12-04T18:30:00Z";
    await render({ on: true, network: true, limited: false, looked_at: lookedAt });

    const date = parseInstant(lookedAt).toLocaleString(DateTime.DATETIME_MED);
    expect(container.textContent).toContain(
      `New and changed photos in your folders appear by themselves. Folders on a network drive are looked at every 6 hours. LibrePhotos last looked through your folders by itself on ${date}.`
    );
  });

  it("says when the folders can only be looked at once an hour", async () => {
    await render({ on: true, network: false, limited: true, looked_at: null });

    expect(container.textContent).toContain(
      "New and changed photos in your folders appear by themselves. Right now LibrePhotos can only look at your folders once an hour."
    );
  });
});
