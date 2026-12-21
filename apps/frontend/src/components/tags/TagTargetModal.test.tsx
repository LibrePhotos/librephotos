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

let phone = false;

beforeAll(async () => {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: phone,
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
  Element.prototype.scrollIntoView = () => {};
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

let root: Root | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
});

async function render(
  mode: "move" | "merge",
  onSubmit = vi.fn<(target: TagNode | null) => void>(),
  tag: TagNode = italy
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    defined(root).render(
      <MantineProvider env="test">
        <TagTargetModal opened onClose={() => {}} mode={mode} tag={tag} tags={tags} onSubmit={onSubmit} />
      </MantineProvider>
    )
  );
  const input = defined(document.querySelector<HTMLInputElement>("input"), "the tag field");
  await act(async () => input.click());
  return onSubmit;
}

const options = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
const optionTexts = () => options().map(option => option.textContent);
const confirm = (label: string) =>
  defined(
    Array.from(document.querySelectorAll("button")).find(button => button.textContent === label),
    label
  );

async function search(text: string) {
  const input = defined(document.querySelector<HTMLInputElement>("input"), "the tag field");
  const setter = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
  await act(async () => {
    setter.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("TagTargetModal", () => {
  it("moves to the top level or into another tag, never into itself, a tag inside it or where it is", async () => {
    await render("move");
    expect(document.body.textContent).toContain("Move Italy");
    expect(optionTexts()).toEqual(["Top level", "Family"]);
    expect(document.querySelector("input")?.getAttribute("placeholder")).toBe(i18n.t("tagalbum.moveto"));
  });

  it("offers no Top level for a tag already there, and finds tags by any step of their path", async () => {
    await render("move", undefined, defined(tags[3]));
    expect(optionTexts()).toEqual(["Travel", "Travel › Italy", "Travel › Italy › Rome"]);
    await search("ital");
    expect(optionTexts()).toEqual(["Travel › Italy", "Travel › Italy › Rome"]);
  });

  it("sends the picked place", async () => {
    const onSubmit = await render("move");
    await act(async () => defined(options().find(option => option.textContent === "Top level")).click());
    await act(async () => confirm("Move").click());
    expect(onSubmit).toHaveBeenCalledWith(null);
  });

  it("moves on Enter once a place is picked", async () => {
    const onSubmit = await render("move");
    await act(async () => defined(options().find(option => option.textContent === "Family")).click());
    await act(async () => {
      defined(document.querySelector("form")).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onSubmit).toHaveBeenCalledWith(tags[3]);
  });

  it("does not focus the list on a phone, so it opens on a tap and not while the sheet slides in", async () => {
    await render("move");
    expect(document.querySelector("input")?.hasAttribute("data-autofocus")).toBe(true);
    await act(async () => root?.unmount());
    phone = true;
    await render("move");
    expect(document.querySelector("input")?.hasAttribute("data-autofocus")).toBe(false);
    phone = false;
  });

  it("merges into any other tag, sorted by path and shown with it", async () => {
    const onSubmit = await render("merge");
    expect(optionTexts()).toEqual(["Family", "Travel", "Travel › Italy › Rome"]);
    await act(async () => defined(options()[2]).click());
    await act(async () => confirm("Merge").click());
    expect(onSubmit).toHaveBeenCalledWith(tags[2]);
  });
});
