import type { PhotoLabelsMode } from "@librephotos/api-client";
import React, { act } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { showsPhotoLabels } from "../../util/photoLabels";
import { renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import { PhotoLabelsField } from "./PhotoLabelsField";

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

describe("Picks and colour labels setting", () => {
  it("starts on Auto and saves the mode picked", async () => {
    const onChange = vi.fn<(patch: { photo_labels: PhotoLabelsMode }) => void>();
    const { container } = await renderInMantine(<PhotoLabelsField mode={undefined} onChange={onChange} />);
    const option = (label: string) =>
      defined(
        [...container.querySelectorAll<HTMLInputElement>("input[type=radio]")].find(
          input => input.labels?.[0]?.textContent === label
        ),
        label
      );
    expect(option("Auto").checked).toBe(true);
    await act(async () => option("Off").click());
    expect(onChange).toHaveBeenLastCalledWith({ photo_labels: "off" });
  });

  it.each([
    ["auto without a labelled photo", false, false],
    ["auto with a labelled photo", true, true],
    ["on", true, true],
    ["off", false, false],
  ])("shows the controls for %s as the server says", (_mode, shows, expected) => {
    expect(showsPhotoLabels({ shows_photo_labels: shows })).toBe(expected);
  });

  it("shows nothing before the user has loaded, or from an older server", () => {
    expect(showsPhotoLabels(undefined)).toBe(false);
    expect(showsPhotoLabels({})).toBe(false);
  });
});
