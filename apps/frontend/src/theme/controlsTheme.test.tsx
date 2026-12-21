import { readFileSync } from "node:fs";
import { createTheme, MantineProvider, Select } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { setUpMantineDom } from "../components/modals/confirmModal.test-utils";
import { TagPicker } from "../components/tags/TagPicker";
import { pickerTags } from "../components/tags/tagPickerRules";
import i18n from "../i18n";
import { defined } from "../util/defined.test-utils";
import { controlsTheme } from "./controlsTheme";
import classes from "./controlsTheme.module.css";

const optionClass = defined(classes.comboboxOption);

const theme = createTheme({ components: controlsTheme });

let root: Root | undefined;

beforeAll(async () => {
  setUpMantineDom();
  Element.prototype.scrollIntoView = () => {};
  await i18n.changeLanguage("en");
});

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
});

async function render(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => defined(root).render(<MantineProvider theme={theme}>{node}</MantineProvider>));
}

const options = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));

describe("combobox options", () => {
  it("rule 9: give the highlighted row the scheme's contrast colour, in the tag picker and in every Select", async () => {
    const css = readFileSync("src/theme/controlsTheme.module.css", "utf8");
    expect(css).toMatch(
      /\.comboboxOption:where\(\[data-combobox-selected\]\)\s*\{\s*color: var\(--mantine-primary-color-contrast\);/
    );

    await render(<Select aria-label="Sort" data={["Name", "Count"]} defaultDropdownOpened />);
    expect(options().length).toBe(2);
    expect(options().every(option => option.classList.contains(optionClass))).toBe(true);
    await act(async () => root?.unmount());

    await render(
      <TagPicker
        aria-label="Add tag"
        entries={pickerTags([{ id: 1, name: "Rome", parent: null }], "name")}
        taken={[]}
        creates
        typed="ro"
        onTypedChange={() => {}}
        onPick={() => {}}
      />
    );
    await act(async () => defined(document.querySelector<HTMLInputElement>('input[aria-label="Add tag"]')).click());
    const highlighted = defined(document.querySelector<HTMLElement>("[data-combobox-selected]"));
    expect(highlighted.classList.contains(optionClass)).toBe(true);
  });
});
