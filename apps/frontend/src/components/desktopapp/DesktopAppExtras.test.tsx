import type { DesktopApp } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { click, renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import { StartWithComputerSetting } from "../settings/StartWithComputerSetting";
import { DesktopAppExtras } from "./DesktopAppExtras";

const stubs = vi.hoisted(() => ({
  get: vi.fn<(endpoint: string) => Promise<unknown>>(),
  post: vi.fn<(endpoint: string, body: unknown) => Promise<unknown>>(),
  keep: vi.fn<(texts: { text: string }) => Promise<void>>(),
  drop: vi.fn<() => Promise<void>>(),
  admin: true,
}));

vi.mock("../../api_client/api", async importOriginal => ({
  ...(await importOriginal<typeof import("../../api_client/api")>()),
  apiClient: {
    get: (endpoint: string) => stubs.get(endpoint),
    post: (endpoint: string, body: unknown) => stubs.post(endpoint, body),
  },
}));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: { is_superuser: stubs.admin } }),
}));
vi.mock("./closedPage", () => ({ keepClosedPage: stubs.keep, dropClosedPage: stubs.drop }));

const ASKS: DesktopApp = {
  available: true,
  platform: "windows",
  opens_with: "desktop_icon",
  starts_with_computer: false,
  ask_to_start_with_computer: true,
};
const QUESTION = "Open LibrePhotos by itself when the computer starts?";

async function render(app: DesktopApp, element = <DesktopAppExtras />) {
  stubs.get.mockResolvedValue(app);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await renderInMantine(<QueryClientProvider client={queryClient}>{element}</QueryClientProvider>);
  await vi.waitFor(() => expect(stubs.get.mock.calls.length).toBe(stubs.admin ? 1 : 0));
}

const button = (label: string) =>
  defined(
    [...document.querySelectorAll("button")].find(item => item.textContent === label),
    label
  );
const question = () => document.body.textContent?.includes(QUESTION);

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  document.body.innerHTML = "";
  vi.clearAllMocks();
  stubs.admin = true;
  stubs.keep.mockResolvedValue();
  stubs.drop.mockResolvedValue();
  stubs.post.mockResolvedValue({ ...ASKS, ask_to_start_with_computer: false });
});

describe("the question whether LibrePhotos opens by itself", () => {
  it.each([
    ["Yes", true],
    ["No", null],
  ])("sends %s once and closes", async (label, on) => {
    await render(ASKS);
    await vi.waitFor(() => expect(question()).toBe(true));
    await click(button(label));
    expect(stubs.post).toHaveBeenCalledExactlyOnceWith("/desktop-app/start-with-computer/", { on });
    await vi.waitFor(() => expect(question()).toBe(false));
  });

  it("closes when the computer refuses it", async () => {
    stubs.post.mockRejectedValue(new Error("not changed"));
    await render(ASKS);
    await vi.waitFor(() => expect(question()).toBe(true));
    await click(button("Yes"));
    await vi.waitFor(() => expect(question()).toBe(false));
  });

  it("says on a Mac how to keep it in the Dock", async () => {
    await render({ ...ASKS, platform: "macos", opens_with: "applications" });
    await vi.waitFor(() => expect(document.body.textContent).toContain("into the Dock"));
  });

  it("is not asked when the server does not want it, or of someone who is no admin", async () => {
    await render({ ...ASKS, ask_to_start_with_computer: false });
    expect(question()).toBe(false);
    stubs.get.mockClear();
    stubs.admin = false;
    await render(ASKS);
    expect(question()).toBe(false);
  });
});

describe("the page for a LibrePhotos that is not open", () => {
  it("is kept with the way to open it on this computer", async () => {
    await render({ ...ASKS, ask_to_start_with_computer: false });
    await vi.waitFor(() => expect(stubs.keep).toHaveBeenCalled());
    expect(stubs.keep.mock.lastCall?.[0].text).toContain("Double-click the LibrePhotos icon on your desktop");
    expect(stubs.drop).not.toHaveBeenCalled();
  });

  it("is dropped where there is no desktop program", async () => {
    await render({ ...ASKS, available: false, opens_with: null, ask_to_start_with_computer: false });
    await vi.waitFor(() => expect(stubs.drop).toHaveBeenCalled());
    expect(stubs.keep).not.toHaveBeenCalled();
  });
});

describe("the switch in the site settings", () => {
  const toggle = () => document.querySelector<HTMLInputElement>("input[type=checkbox]");

  it("turns it on and off", async () => {
    await render(ASKS, <StartWithComputerSetting />);
    await vi.waitFor(() => expect(toggle()?.checked).toBe(false));
    stubs.post.mockResolvedValue({ ...ASKS, starts_with_computer: true });
    await click(defined(toggle(), "the switch"));
    expect(stubs.post).toHaveBeenLastCalledWith("/desktop-app/start-with-computer/", { on: true });
    await vi.waitFor(() => expect(toggle()?.checked).toBe(true));
    await click(defined(toggle(), "the switch"));
    expect(stubs.post).toHaveBeenLastCalledWith("/desktop-app/start-with-computer/", { on: false });
  });

  it("is not there where LibrePhotos cannot do it", async () => {
    await render({ ...ASKS, starts_with_computer: null }, <StartWithComputerSetting />);
    expect(toggle()).toBeNull();
  });
});
