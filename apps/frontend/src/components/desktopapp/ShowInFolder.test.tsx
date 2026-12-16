import type { DesktopApp } from "@librephotos/api-client";
import { MantineProvider, Menu } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api_client/apiError";
import i18n from "../../i18n";
import { notification } from "../../service/notifications";
import { Notifications } from "../../service/notifications/toasts.test-utils";
import { setUpMantineDom } from "../modals/confirmModal.test-utils";
import { ShowInFolderItem, ShowInFolderLink } from "./ShowInFolder";

const stubs = vi.hoisted(() => ({
  get: vi.fn<(endpoint: string) => Promise<unknown>>(),
  post: vi.fn<(endpoint: string) => Promise<unknown>>(),
}));

vi.mock("../../api_client/api", async importOriginal => ({
  ...(await importOriginal<typeof import("../../api_client/api")>()),
  apiClient: { get: stubs.get, post: stubs.post },
}));

const ON_WINDOWS: DesktopApp = {
  available: true,
  platform: "windows",
  opens_with: "desktop_icon",
  starts_with_computer: null,
  ask_to_start_with_computer: false,
};
const ON_A_MAC: DesktopApp = { ...ON_WINDOWS, platform: "macos", opens_with: "dock" };
const ON_LINUX: DesktopApp = { ...ON_WINDOWS, platform: "linux", opens_with: "app_menu" };
const ELSEWHERE: DesktopApp = { ...ON_WINDOWS, available: false, platform: null, opens_with: null };

let root: Root;
let container: HTMLDivElement;

const flush = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  vi.clearAllMocks();
  stubs.get.mockResolvedValue(ON_WINDOWS);
  stubs.post.mockResolvedValue({ shown: true });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await act(async () => notification.hide("show-in-folder"));
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

async function render(children: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <MantineProvider env="test">
          <Notifications />
          {children}
        </MantineProvider>
      </QueryClientProvider>
    )
  );
  await flush();
}

const button = (label: string) => [...container.querySelectorAll("button")].find(item => item.textContent === label);
const click = async (label: string) => {
  await act(async () => button(label)?.click());
  await flush();
};
const refused = (status: number, code: string) =>
  new ApiError("Refused", status, null, "/photos/p1/show-in-folder/", {
    errors: [{ field: null, message: "Internal words.", code }],
  });

describe("Show in Finder and Show in File Explorer", () => {
  it.each([
    [ON_WINDOWS, "Show in File Explorer"],
    [ON_A_MAC, "Show in Finder"],
    [ON_LINUX, "Show in folder"],
  ])("is named after the file manager the server knows", async (app, label) => {
    stubs.get.mockResolvedValue(app);
    await render(<ShowInFolderLink photoId="p1" />);
    await click(label);
    expect(stubs.post).toHaveBeenCalledExactlyOnceWith("/photos/p1/show-in-folder/");
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it.each([ELSEWHERE, { ...ON_WINDOWS, platform: "something_newer" }])("is not there for %o", async app => {
    stubs.get.mockResolvedValue(app);
    await render(<ShowInFolderLink photoId="p1" />);
    expect(stubs.get).toHaveBeenCalledExactlyOnceWith("/desktop-app/");
    expect(container.querySelector("button")).toBeNull();
  });

  it("is not there while the server does not answer", async () => {
    stubs.get.mockRejectedValue(new ApiError("Not Found", 404));
    await render(<ShowInFolderLink photoId="p1" />);
    expect(container.querySelector("button")).toBeNull();
  });

  it.each([
    [refused(404, "drive_not_connected"), "The drive with this photo is not connected. Plug it in and try again."],
    [refused(404, "another_drive"), "This looks like another drive, not the one with your photos."],
    [refused(404, "file_missing"), "If you moved it to another folder of your library, scan your photos."],
    [refused(403, "folder_unreadable"), "LibrePhotos may not read this folder. Check its permissions."],
    [refused(403, "folder_blocked_by_macos"), "System Settings > Privacy & Security > Files and Folders"],
    [refused(409, "not_in_library"), "is in a folder that no longer belongs to your library."],
    [refused(429, "throttled"), "Wait a minute and try again."],
    [refused(409, "not_opened"), "Something went wrong. Try again."],
    [new TypeError("Failed to fetch"), "Something went wrong. Try again."],
  ])("says what to do (%#)", async (error, text) => {
    stubs.post.mockRejectedValue(error);
    await render(<ShowInFolderLink photoId="p1" />);
    await click("Show in File Explorer");
    await click("Show in File Explorer");
    const alerts = document.querySelectorAll("[role=alert]");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.textContent).toContain("The folder was not opened");
    expect(alerts[0]?.textContent).toContain(text);
    expect(alerts[0]?.textContent).not.toContain("Internal words");
  });

  it("takes the message away once the folder opened", async () => {
    stubs.post.mockRejectedValueOnce(refused(404, "drive_not_connected"));
    await render(<ShowInFolderLink photoId="p1" />);
    await click("Show in File Explorer");
    const hide = vi.spyOn(notification, "hide");
    await click("Show in File Explorer");
    expect(hide).toHaveBeenCalledWith("show-in-folder");
  });

  const photoMenu = (
    <Menu defaultOpened withinPortal={false} transitionProps={{ duration: 0 }}>
      <Menu.Target>
        <button type="button">menu</button>
      </Menu.Target>
      <Menu.Dropdown>
        <ShowInFolderItem photoId="p1" />
      </Menu.Dropdown>
    </Menu>
  );

  it("does not cover the menu with the last message when it is opened again", async () => {
    stubs.post.mockRejectedValue(refused(404, "drive_not_connected"));
    await render(photoMenu);
    await click("Show in File Explorer");
    const hide = vi.spyOn(notification, "hide");
    await click("menu");
    expect(button("Show in File Explorer")).toBeDefined();
    expect(hide).toHaveBeenCalledWith("show-in-folder");
  });

  it("still tells how it went after the menu closed", async () => {
    stubs.post.mockResolvedValue({ shown: false });
    await render(photoMenu);
    await click("Show in File Explorer");
    expect(button("Show in File Explorer")).toBeUndefined();
    expect(document.querySelector("[role=alert]")?.textContent).toContain("The folder opens in a moment");
  });
});
