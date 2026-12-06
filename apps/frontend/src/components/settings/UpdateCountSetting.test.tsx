import type { SiteSettings, SiteSettingsUpdate } from "@librephotos/api-client";
import React from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { click, renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import { UpdateCountSetting } from "./UpdateCountSetting";

type Settings = Pick<SiteSettings, "update_check" | "update_check_count" | "update_check_count_locked">;

const stubs = vi.hoisted(() => ({
  settings: undefined as Settings | undefined,
  save: vi.fn<(input: SiteSettingsUpdate) => void>(),
}));

vi.mock("../../api_client/settings/hooks", () => ({ useGetSettingsQuery: () => ({ data: stubs.settings }) }));
vi.mock("./useSaveSiteSettings", () => ({ useSaveSiteSettings: () => stubs.save }));

async function render() {
  const { container } = await renderInMantine(<UpdateCountSetting />);
  return container;
}

function toggle(container: HTMLElement): HTMLInputElement {
  return defined(container.querySelector<HTMLInputElement>("input[type=checkbox]"), "the switch");
}

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  document.body.innerHTML = "";
  vi.clearAllMocks();
  stubs.settings = { update_check: true, update_check_count: false, update_check_count_locked: false };
});

describe("UpdateCountSetting", () => {
  it("is off until an admin says yes, and says what it sends", async () => {
    const container = await render();
    expect(toggle(container).checked).toBe(false);
    expect(container.textContent).toContain(i18n.t("sitesettings.updatecount"));
    expect(container.textContent).toContain("random ID for this server");
  });

  it("turns counting on and off with one click", async () => {
    const container = await render();
    await click(toggle(container));
    expect(stubs.save).toHaveBeenLastCalledWith({ update_check_count: true });
    stubs.settings = { update_check: true, update_check_count: true, update_check_count_locked: false };
    const on = await render();
    await click(toggle(on));
    expect(stubs.save).toHaveBeenLastCalledWith({ update_check_count: false });
  });

  it.each([
    ["the release check is off", { update_check: false, update_check_count: true, update_check_count_locked: false }],
    ["the environment locks it", { update_check: true, update_check_count: true, update_check_count_locked: true }],
  ])("is off and disabled when %s", async (_name, settings) => {
    stubs.settings = settings;
    const container = await render();
    expect(toggle(container).checked).toBe(false);
    expect(toggle(container).disabled).toBe(true);
    expect(container.textContent).toContain(i18n.t("sitesettings.updatecount_unavailable"));
  });

  it("shows nothing for an older backend", async () => {
    stubs.settings = { update_check: true };
    const container = await render();
    expect(container.querySelector("input")).toBeNull();
  });
});
