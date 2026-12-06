import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { LogoutWhileUploadingModal } from "./LogoutWhileUploadingModal";
import { uploadItem } from "./uploadItem.test-utils";
import type { UploadItem } from "./uploadQueueState";
import { createQueueStore, type QueueStore } from "./uploadQueueStore";
import { useLogoutGuard } from "./useLogoutGuard";

const stubs = vi.hoisted(() => ({
  logout: vi.fn<() => void>(),
}));

let nextId = 0;
const item = (status: UploadItem["status"]): UploadItem => {
  nextId += 1;
  return uploadItem(`item-${nextId}`, status, { file: new File([], `${status}.jpg`) });
};

let store: QueueStore;
const queue = (isUploading: boolean, items: UploadItem[]) => {
  store = createQueueStore({ items, run: isUploading ? "uploading" : "idle" });
};

let requestLogout = () => {};
function Harness() {
  const guard = useLogoutGuard(stubs.logout, store);
  requestLogout = guard.requestLogout;
  return <LogoutWhileUploadingModal {...guard.modalProps} />;
}

let root: Root;
let container: HTMLDivElement;

const render = async () => {
  await act(async () => {
    root.render(
      // env="test" renders the modal without transitions.
      <MantineProvider env="test">
        <Harness />
      </MantineProvider>
    );
  });
};

const button = (label: string) =>
  defined(Array.from(document.querySelectorAll("button")).find(b => b.textContent === label));
const click = (el: HTMLElement) =>
  act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
const dialogText = () => document.querySelector('[role="dialog"]')?.textContent ?? null;

beforeAll(async () => {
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
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

describe("useLogoutGuard", () => {
  it("logs out straight away when the queue is empty", async () => {
    queue(false, []);
    await render();
    await act(async () => requestLogout());
    expect(stubs.logout).toHaveBeenCalledTimes(1);
    expect(dialogText()).toBeNull();
  });

  it("logs out straight away when no upload runs", async () => {
    queue(false, [item("done")]);
    await render();
    await act(async () => requestLogout());
    expect(stubs.logout).toHaveBeenCalledTimes(1);
  });

  it("asks first while uploading; keep uploading closes the dialog without logging out", async () => {
    queue(true, [item("done"), item("uploading"), item("pending"), item("pending")]);
    await render();
    await act(async () => requestLogout());

    expect(stubs.logout).not.toHaveBeenCalled();
    expect(dialogText()).toContain("Log out while uploading?");
    expect(dialogText()).toContain("3 files have not been uploaded yet");

    await click(button("Keep uploading"));
    expect(dialogText()).toBeNull();
    expect(stubs.logout).not.toHaveBeenCalled();
    expect(store.get().run).toBe("uploading");
  });

  it("asks first while the tab's queue uploads, also when no upload provider is mounted", async () => {
    queue(false, []);
    await render();
    await act(async () => {
      store.dispatch({ type: "added", items: [item("pending")] });
      store.dispatch({ type: "runStarted" });
    });
    await act(async () => requestLogout());

    expect(stubs.logout).not.toHaveBeenCalled();
    expect(dialogText()).toContain("1 file has not been uploaded yet");
  });

  it("stops the upload and logs out on confirm", async () => {
    queue(true, [item("uploading")]);
    await render();
    await act(async () => requestLogout());
    expect(dialogText()).toContain("1 file has not been uploaded yet");

    await click(button("Stop and log out"));
    expect(store.get().run).toBe("cancelling");
    expect(stubs.logout).toHaveBeenCalledTimes(1);
  });
});
