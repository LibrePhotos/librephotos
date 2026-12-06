import type { SiteSettings, SiteSettingsUpdate } from "@librephotos/api-client";
import React from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { click, dialogButton, openDialog, renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import { PromptQueueProvider } from "../prompts/PromptQueueProvider";
import { mayAskAboutServerCount } from "./askAboutServerCount";
import { ServerCountPrompt } from "./ServerCountPrompt";

type Settings = Pick<
  SiteSettings,
  "update_check" | "update_check_count" | "update_check_count_asked" | "update_check_count_locked"
>;

const stubs = vi.hoisted(() => ({
  user: { id: 1, is_superuser: true } as { id: number; is_superuser: boolean } | undefined,
  settings: {} as Settings,
  saved: [] as SiteSettingsUpdate[],
}));

vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
}));
vi.mock("../../api_client/settings/hooks", () => ({ useGetSettingsQuery: () => ({ data: stubs.settings }) }));
vi.mock("../upload", () => ({ useUpload: () => ({ items: [] }) }));
vi.mock("../settings/useSaveSiteSettings", () => ({
  useSaveSiteSettings: () => (input: SiteSettingsUpdate) => {
    stubs.saved.push(input);
    stubs.settings = { ...stubs.settings, update_check_count_asked: true };
  },
}));

const ASKING: Settings = {
  update_check: true,
  update_check_count: false,
  update_check_count_asked: false,
  update_check_count_locked: false,
};

async function render() {
  const view = await renderInMantine(
    <PromptQueueProvider>
      <ServerCountPrompt />
    </PromptQueueProvider>
  );
  await vi.waitFor(() => undefined);
  return view;
}

async function dialogShows(timeout = 4000): Promise<boolean> {
  try {
    await vi.waitFor(() => expect(openDialog()).not.toBeNull(), { timeout });
    return true;
  } catch {
    return false;
  }
}

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  document.body.innerHTML = "";
  stubs.user = { id: 1, is_superuser: true };
  stubs.settings = { ...ASKING };
  stubs.saved = [];
});

describe("mayAskAboutServerCount", () => {
  const admin = { is_superuser: true };
  it.each([
    ["an admin who was never asked", admin, ASKING, true],
    ["a user who is not an admin", { is_superuser: false }, ASKING, false],
    ["an answered question", admin, { ...ASKING, update_check_count_asked: true }, false],
    ["a server whose release check is off", admin, { ...ASKING, update_check: false }, false],
    ["a server the environment keeps uncounted", admin, { ...ASKING, update_check_count_locked: true }, false],
    ["an older backend", admin, { update_check: true }, false],
  ])("%s", (_name, user, settings, asks) => {
    expect(mayAskAboutServerCount(user, settings)).toBe(asks);
  });
});

describe("ServerCountPrompt", () => {
  it("asks an admin and says what is sent", async () => {
    await render();
    expect(await dialogShows()).toBe(true);
    const dialog = defined(openDialog());
    expect(dialog.textContent).toContain(i18n.t("servercount.title"));
    expect(dialog.textContent).toContain("a random ID for this server, its version and how it was installed");
    expect(dialog.textContent).toContain("no IP address is kept");
    const privacy = defined(dialog.querySelector<HTMLAnchorElement>("a[href]"));
    expect(privacy.href).toBe("https://docs.librephotos.com/datenschutz");
  });

  it("counts the server only after a yes", async () => {
    await render();
    expect(await dialogShows()).toBe(true);
    await click(dialogButton(i18n.t("servercount.yes")));
    expect(stubs.saved).toEqual([{ update_check_count: true }]);
  });

  it("saves a no", async () => {
    await render();
    expect(await dialogShows()).toBe(true);
    await click(dialogButton(i18n.t("servercount.no")));
    expect(stubs.saved).toEqual([{ update_check_count: false }]);
  });

  it("never asks someone who is not an admin", async () => {
    stubs.user = { id: 2, is_superuser: false };
    await render();
    expect(await dialogShows(500)).toBe(false);
  });

  it("never asks again once answered", async () => {
    stubs.settings = { ...ASKING, update_check_count_asked: true };
    await render();
    expect(await dialogShows(500)).toBe(false);
  });
});
