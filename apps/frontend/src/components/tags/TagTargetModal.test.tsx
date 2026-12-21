import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { TagTargetModal } from "./TagTargetModal";
import type { TagNode } from "./tagTree";

const tags: TagNode[] = [
  { id: 1, name: "Travel", parent: null },
  { id: 2, name: "Italy", parent: 1 },
  { id: 3, name: "Rome", parent: 2 },
  { id: 4, name: "Family", parent: null },
];
const italy = defined(tags[1]);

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
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

let root: Root | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
});

async function render(mode: "move" | "merge", onSubmit = vi.fn<(target: TagNode | null) => void>()) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    defined(root).render(
      <MantineProvider env="test">
        <TagTargetModal opened onClose={() => {}} mode={mode} tag={italy} tags={tags} onSubmit={onSubmit} />
      </MantineProvider>
    )
  );
  const input = defined(document.querySelector<HTMLInputElement>("input"), "the tag field");
  await act(async () => input.click());
  return onSubmit;
}

const options = () => Array.from(document.querySelectorAll<HTMLElement>(".mantine-Select-option"));
const optionTexts = () => options().map(option => option.textContent);
const confirm = (label: string) =>
  defined(
    Array.from(document.querySelectorAll("button")).find(button => button.textContent === label),
    label
  );

describe("TagTargetModal", () => {
  it("moves to the top level or into another tag, never into itself or a tag inside it", async () => {
    await render("move");
    expect(document.body.textContent).toContain("Move Italy");
    expect(optionTexts()).toEqual(["Top level", "Travel", "Family"]);
  });

  it("keeps Move off for the parent the tag already has", async () => {
    await render("move");
    await act(async () => defined(options().find(option => option.textContent === "Travel")).click());
    expect(confirm("Move").disabled).toBe(true);
  });

  it("sends the picked place", async () => {
    const onSubmit = await render("move");
    await act(async () => defined(options().find(option => option.textContent === "Top level")).click());
    await act(async () => confirm("Move").click());
    expect(onSubmit).toHaveBeenCalledWith(null);
  });

  it("merges into any other tag, shown with its path", async () => {
    const onSubmit = await render("merge");
    expect(optionTexts()).toEqual(["Travel", "Travel › Italy › Rome", "Family"]);
    await act(async () => defined(options()[1]).click());
    await act(async () => confirm("Merge").click());
    expect(onSubmit).toHaveBeenCalledWith(tags[2]);
  });
});
