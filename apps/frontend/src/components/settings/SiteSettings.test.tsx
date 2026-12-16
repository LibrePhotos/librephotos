/**
 * The Site settings card: it shows what the server stores and saves a switch at once.
 */
import type { SiteSettingsUpdate } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { SiteSettings } from "./SiteSettings";

const mocks = vi.hoisted(() => ({
  save: vi.fn<(input: SiteSettingsUpdate) => Promise<boolean>>(),
  settingsQuery: {
    isLoading: false,
    dataUpdatedAt: 1,
    data: {
      allow_registration: false,
      allow_upload: true,
      skip_patterns: "@eaDir",
      map_api_key: "",
      map_api_provider: "nominatim",
      map_tile_provider: "photoprism",
      captioning_model: "lfm2_vl_450m",
      tagging_model: "openclip_vitb32",
      ocr_model: "None",
      face_recognition_model: "buffalo_sc",
      nextcloud_enabled: false,
      auto_create_user_directory: false,
    },
  },
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../api_client/settings/hooks", () => ({ useGetSettingsQuery: () => mocks.settingsQuery }));
vi.mock("./useSaveSiteSettings", () => ({
  useSaveSiteSettingsAsync: () => mocks.save,
  useSaveSiteSettings: () => (input: SiteSettingsUpdate) => void mocks.save(input),
}));
// Its own test: TrashRetentionSetting.test.tsx.
vi.mock("./TrashRetentionSetting", () => ({ TrashRetentionSetting: () => null }));
vi.mock("./StartWithComputerSetting", () => ({ StartWithComputerSetting: () => null }));
vi.mock("./UpdateCheckSetting", () => ({ UpdateCheckSetting: () => null }));
vi.mock("./ParallelWorkersSetting", () => ({ ParallelWorkersSetting: () => null }));
// Its own test: PlaceNameLanguageSetting.test.tsx. The card tells it which provider is set.
vi.mock("./PlaceNameLanguageSetting", () => ({
  PlaceNameLanguageSetting: ({ provider }: { provider?: { label: string; data: { place_language: boolean } } }) => (
    <span data-place-language={`${provider?.label} ${provider?.data.place_language}`} />
  ),
}));
vi.mock("./ScanSettings", () => ({
  LABEL_SPAN: { base: 12, sm: 8 },
  CONTROL_SPAN: { base: 12, sm: 4 },
  SkipPatternsSetting: () => null,
  MissingPhotosLimitSetting: () => null,
}));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver = class implements ResizeObserver {
    observe() {}

    unobserve() {}

    disconnect() {}
  };
  Element.prototype.scrollIntoView = () => {};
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

beforeEach(async () => {
  mocks.save.mockReset().mockResolvedValue(true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider>
        <SiteSettings />
      </MantineProvider>
    );
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  mocks.settingsQuery.data.map_api_provider = "nominatim";
});

/** Renders the card again as if the server stored ``provider`` as the Map Provider. */
async function renderWithMapProvider(provider: string) {
  mocks.settingsQuery.data.map_api_provider = provider;
  await act(async () => {
    root.render(
      <MantineProvider>
        <SiteSettings key={provider} />
      </MantineProvider>
    );
  });
}

function inputShowing(value: string): HTMLInputElement | undefined {
  return [...container.querySelectorAll<HTMLInputElement>("input")].find(input => input.value === value);
}

async function pickLargestOcrModel(shown: string) {
  const select = defined(inputShowing(shown));
  await act(async () => select.click());
  const list = document.getElementById(select.getAttribute("aria-controls") ?? "");
  const options = defined(list ?? undefined).querySelectorAll<HTMLElement>('[role="option"]');
  await act(async () => defined(options[options.length - 1]).click());
}

function switchLabelled(label: string): HTMLInputElement {
  const input = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find(
    candidate => candidate.closest(".mantine-Switch-root")?.textContent?.includes(label) === true
  );
  return defined(input);
}

describe("SiteSettings", () => {
  it("shows the stored values", () => {
    expect(switchLabelled("sitesettings.headerupload").checked).toBe(true);
    expect(switchLabelled("sitesettings.header").checked).toBe(false);
  });

  it("saves a switch as soon as it is flipped", async () => {
    await act(async () => switchLabelled("sitesettings.headerupload").click());
    expect(mocks.save).toHaveBeenCalledWith({ allow_upload: false });
  });

  it("sends each flip of a switch, the second once the first save is back", async () => {
    let answer: (saved: boolean) => void = () => undefined;
    mocks.save.mockReturnValueOnce(new Promise<boolean>(resolve => (answer = resolve)));
    mocks.save.mockReturnValueOnce(new Promise<boolean>(() => {}));
    await act(async () => switchLabelled("sitesettings.headerupload").click());
    await act(async () => switchLabelled("sitesettings.headerupload").click());
    expect(mocks.save.mock.calls.map(([input]) => input)).toEqual([{ allow_upload: false }]);
    await act(async () => answer(true));
    expect(mocks.save.mock.calls.map(([input]) => input)).toEqual([{ allow_upload: false }, { allow_upload: true }]);
  });

  it("shows the stored value of a switch again when its save is refused", async () => {
    mocks.save.mockResolvedValue(false);
    await act(async () => switchLabelled("sitesettings.headerupload").click());
    expect(switchLabelled("sitesettings.headerupload").checked).toBe(true);
  });

  it("keeps an API key being typed when the settings are fetched again", async () => {
    await renderWithMapProvider("mapbox");
    const field = defined(inputShowing(""), "the API key field");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(field, "secret-key");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });

    mocks.settingsQuery.dataUpdatedAt = 2;
    mocks.settingsQuery.data = { ...mocks.settingsQuery.data };
    await act(async () => {
      root.render(
        <MantineProvider>
          <SiteSettings key="mapbox" />
        </MantineProvider>
      );
    });
    expect(inputShowing("secret-key")).toBeDefined();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("offers the offline ExifTool provider without an API key field", async () => {
    await renderWithMapProvider("exiftool");
    expect(inputShowing("sitesettings.option_offline")).toBeDefined();
    expect(container.textContent).not.toContain("sitesettings.map_api_key_header");
  });

  it("asks for an API key for a commercial provider", async () => {
    await renderWithMapProvider("mapbox");
    expect(inputShowing("Mapbox")).toBeDefined();
    expect(container.textContent).toContain("sitesettings.map_api_key_header");
  });

  it("tells the place-name language whether the provider can be asked for one", async () => {
    const placeLanguage = () => container.querySelector("[data-place-language]")?.getAttribute("data-place-language");
    expect(placeLanguage()).toBe("Nominatim (OpenStreetMap) true");
    await renderWithMapProvider("mapbox");
    expect(placeLanguage()).toBe("Mapbox false");
    await renderWithMapProvider("exiftool");
    expect(placeLanguage()).toBe("ExifTool false");
  });

  it("warns before text recognition is turned on", async () => {
    await pickLargestOcrModel("sitesettings.model_none");

    await vi.waitFor(() => expect(document.body.textContent).toContain("sitesettings.ocr_warning_header"));
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("changes the model of text recognition that is on without a warning", async () => {
    mocks.settingsQuery.data.ocr_model = "ppocrv6_tiny";
    await renderWithMapProvider("photon");

    await pickLargestOcrModel("sitesettings.option_fastest");

    expect(mocks.save).toHaveBeenCalledWith({ ocr_model: "ppocrv6_medium" });
    mocks.settingsQuery.data.ocr_model = "None";
  });

  it("renders the model settings without saving anything", () => {
    expect(container.textContent).toContain("sitesettings.ocr_model_header");
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
