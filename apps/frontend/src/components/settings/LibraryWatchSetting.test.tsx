import type { SiteSettings, SiteSettingsUpdate } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { setUpMantineDom } from "../modals/confirmModal.test-utils";
import { LibraryWatchSetting } from "./LibraryWatchSetting";

const stubs = vi.hoisted(() => ({
  save: vi.fn<(input: SiteSettingsUpdate) => Promise<boolean>>(),
  query: {
    data: undefined as Partial<SiteSettings> | undefined,
    dataUpdatedAt: 1,
    refetch: vi.fn<() => Promise<unknown>>(),
  },
  notice: vi.fn<() => void>(),
}));

vi.mock("../../api_client/settings/hooks", () => ({
  useGetSettingsQuery: () => stubs.query,
  useRefreshSiteSettings: () => stubs.query.refetch,
}));
vi.mock("../../service/notifications", async importOriginal => {
  const actual = await importOriginal<typeof import("../../service/notifications")>();
  return { ...actual, notification: { ...actual.notification, saveUnconfirmed: stubs.notice } };
});
vi.mock("./useSaveSiteSettings", () => ({ useSaveSiteSettingsAsync: () => stubs.save }));

let container: HTMLElement;
let root: Root;

async function render(settings: Partial<SiteSettings>) {
  stubs.query = { ...stubs.query, data: settings, dataUpdatedAt: 1 };
  await act(async () => {
    root.render(
      <MantineProvider env="test">
        <LibraryWatchSetting />
      </MantineProvider>
    );
  });
}

const toggle = () => container.querySelector<HTMLInputElement>('input[type="checkbox"]');

describe("LibraryWatchSetting", () => {
  beforeAll(async () => {
    setUpMantineDom();
    await i18n.changeLanguage("en");
  });

  beforeEach(() => {
    stubs.save.mockReset().mockResolvedValue(true);
    stubs.query.refetch.mockReset().mockResolvedValue({});
    stubs.notice.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it("turns it on", async () => {
    await render({ library_watch: false, library_watch_limited: false });
    expect(container.textContent).toContain("New photos appear by themselves");
    await act(async () => defined(toggle()).click());
    expect(stubs.save).toHaveBeenCalledWith({ library_watch: true });
  });

  it("says when a save never answers and reads the settings again", async () => {
    vi.useFakeTimers();
    let answerRefresh: () => void = () => undefined;
    stubs.query.refetch.mockReturnValue(
      new Promise(resolve => {
        answerRefresh = () => resolve({});
      })
    );
    stubs.save.mockReturnValue(new Promise<boolean>(() => undefined));
    await render({ library_watch: false, library_watch_limited: false });
    await act(async () => defined(toggle()).click());

    await act(async () => vi.advanceTimersByTime(30_000));

    expect(stubs.notice).toHaveBeenCalledTimes(1);
    expect(stubs.query.refetch).toHaveBeenCalledTimes(1);
    expect(defined(toggle()).checked).toBe(false);

    await act(async () => defined(toggle()).click());
    await act(async () => answerRefresh());
    expect(defined(toggle()).checked).toBe(true);
  });

  it("says when too few folders may be watched", async () => {
    await render({ library_watch: true, library_watch_limited: false });
    expect(container.textContent).not.toContain("fs.inotify.max_user_watches");
    await render({ library_watch: true, library_watch_limited: true });
    expect(container.textContent).toContain("fs.inotify.max_user_watches");
    await render({ library_watch: false, library_watch_limited: true });
    expect(container.textContent).not.toContain("fs.inotify.max_user_watches");
  });

  it("shows nothing without the setting", async () => {
    await render({});
    expect(toggle()).toBeNull();
  });
});
