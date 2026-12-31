import { MantineProvider } from "@mantine/core";
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { TagPicker } from "./TagPicker";
import { pickerTags } from "./tagPickerRules";
import type { TagNode } from "./tagTree";
import type { TagPick } from "./useTagPicker";

const tags: TagNode[] = [
  { id: 1, name: "Travel", parent: null },
  { id: 2, name: "Italy", parent: 1 },
  { id: 3, name: "Rome", parent: 2 },
  { id: 4, name: "Grandparents", parent: null },
  { id: 5, name: "Family", parent: null },
  { id: 6, name: "Bär", parent: null },
  { id: 7, name: "Garten", parent: null },
  { id: 8, name: "Gärten", parent: null },
];

type Options = Readonly<{
  taken?: string[];
  list?: TagNode[];
  splitsPaste?: boolean;
  autoFocus?: boolean;
  limit?: number;
}>;

type Spies = Readonly<{
  picks: TagPick[];
  submitted: ReturnType<typeof vi.fn<() => void>>;
  escaped: ReturnType<typeof vi.fn<() => void>>;
}>;

let root: Root | undefined;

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
  Element.prototype.scrollIntoView = () => {};
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
});

function Harness({ options, spies }: Readonly<{ options: Options; spies: Spies }>) {
  const [typed, setTyped] = useState("");
  return (
    <TagPicker
      aria-label="Add tag"
      autoFocus={options.autoFocus}
      entries={pickerTags(options.list ?? tags, "name")}
      taken={options.taken ?? []}
      creates
      limit={options.limit}
      splitsPaste={options.splitsPaste}
      typed={typed}
      onTypedChange={setTyped}
      onPick={pick => spies.picks.push(pick)}
      onSubmitEmpty={spies.submitted}
      onEscape={spies.escaped}
    />
  );
}

async function render(options: Options = {}) {
  const spies: Spies = {
    picks: [],
    submitted: vi.fn<() => void>(),
    escaped: vi.fn<() => void>(),
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    defined(root).render(
      <MantineProvider env="test">
        <Harness options={options} spies={spies} />
      </MantineProvider>
    )
  );
  return spies;
}

const field = () => defined(document.querySelector<HTMLInputElement>('input[aria-label="Add tag"]'), "the field");
const rows = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
const rowTexts = () => rows().map(row => row.textContent);
const highlighted = () =>
  rows()
    .filter(row => row.hasAttribute("data-combobox-selected"))
    .map(row => row.textContent);
const picked = (spies: Spies) =>
  spies.picks.map(pick => (pick.kind === "create" ? `+${pick.name}` : pick.entry.tag.name));

async function type(text: string) {
  const setter = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
  await act(async () => {
    setter.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(key: string) {
  const event = new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true });
  await act(async () => {
    field().dispatchEvent(event);
  });
  return event;
}

async function paste(text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: () => text } });
  await act(async () => {
    field().dispatchEvent(event);
  });
  return event;
}

describe("the tag picker's rules", () => {
  it("rule 1: stays closed on focus alone, opens on typing, ArrowDown or a click, and closes empty after a pick", async () => {
    const spies = await render({ autoFocus: true });
    expect(document.activeElement).toBe(field());
    expect(rows()).toHaveLength(0);
    await act(async () => field().focus());
    expect(rows()).toHaveLength(0);
    await press("ArrowDown");
    expect(rows().length).toBeGreaterThan(0);
    await press("Escape");
    expect(rows()).toHaveLength(0);
    await act(async () => field().click());
    expect(rows().length).toBeGreaterThan(0);
    await press("Escape");
    await type("rom");
    expect(rowTexts()).toContain("Travel › Italy › Rome");
    await press("Enter");
    expect(picked(spies)).toEqual(["Rome"]);
    expect(rows()).toHaveLength(0);
  });

  it("rule 2: highlights the best match only while there is text; an empty Enter adds nothing", async () => {
    const spies = await render();
    await act(async () => field().click());
    expect(highlighted()).toEqual([]);
    await press("Enter");
    expect(spies.picks).toEqual([]);
    expect(spies.submitted).toHaveBeenCalledTimes(1);
    await type("ital");
    expect(highlighted()).toEqual(["Travel › Italy"]);
    await type("");
    expect(highlighted()).toEqual([]);
  });

  it("rule 3: shows a tag already there as a checked row that Enter does not take", async () => {
    const spies = await render({ taken: ["Grandparents"] });
    await type("gra");
    expect(rowTexts()).toEqual(["Grandparents", i18n.t("tagpicker.create", { name: "gra" })]);
    expect(rows()[0]?.getAttribute("aria-disabled")).toBe("true");
    expect(rows()[0]?.querySelector(`[aria-label="${i18n.t("tagpicker.added")}"]`)).not.toBeNull();
    expect(highlighted()).toEqual([]);
    await press("Enter");
    expect(spies.picks).toEqual([]);
    expect(field().value).toBe("gra");
  });

  it("rule 4: offers Create only for a name no tag has in any case, keeps accents apart, and attaches the exact tag", async () => {
    const spies = await render();
    await type("family");
    expect(rowTexts()).toEqual(["Family"]);
    await type("Bar");
    expect(rowTexts()).toEqual([i18n.t("tagpicker.create", { name: "Bar" })]);
    expect(highlighted()).toEqual([i18n.t("tagpicker.create", { name: "Bar" })]);
    await press("Enter");
    await type("Gärten");
    expect(highlighted()).toEqual(["Gärten"]);
    await press("Enter");
    await type("ten");
    await act(async () => defined(rows().find(row => row.textContent === "Gärten")).click());
    expect(picked(spies)).toEqual(["+Bar", "Gärten", "Gärten"]);
  });

  it("rule 4: highlights the Create row only when no tag matches the text", async () => {
    await render();
    await type("Ro");
    expect(highlighted()).toEqual(["Travel › Italy › Rome"]);
    expect(rowTexts()).toContain(i18n.t("tagpicker.create", { name: "Ro" }));
  });

  it("rule 5: Escape closes the list, then clears the text, then leaves; Enter after a closing Escape does nothing", async () => {
    const spies = await render();
    await type("rom");
    const first = await press("Escape");
    expect(rows()).toHaveLength(0);
    expect(field().value).toBe("rom");
    expect(field().getAttribute("data-mantine-stop-propagation")).toBe("true");
    expect(first.defaultPrevented).toBe(false);
    await press("Enter");
    expect(spies.picks).toEqual([]);
    await press("Escape");
    expect(field().value).toBe("");
    expect(spies.escaped).not.toHaveBeenCalled();
    expect(field().hasAttribute("data-mantine-stop-propagation")).toBe(false);
    await press("Escape");
    expect(spies.escaped).toHaveBeenCalledTimes(1);
    await type("rom");
    await press("Escape");
    await press("ArrowDown");
    await press("Enter");
    expect(picked(spies)).toEqual(["Rome"]);
  });

  it("rule 6: pasted text in the viewer is typed text and attaches nothing by itself", async () => {
    const spies = await render();
    const event = await paste("ven, Lisbon trip");
    expect(event.defaultPrevented).toBe(false);
    expect(spies.picks).toEqual([]);
  });

  it("rule 6: a pasted list in the dialog resolves names to tags, the rest through Create", async () => {
    const spies = await render({ splitsPaste: true, taken: ["Travel"] });
    const event = await paste("family, Picnic 2025, travel,Gärten");
    expect(event.defaultPrevented).toBe(true);
    expect(picked(spies)).toEqual(["Family", "+Picnic 2025", "Gärten"]);
    expect(field().value).toBe("");
  });

  it("rule 8: says how many more match than the list shows", async () => {
    await render({ limit: 3 });
    await act(async () => field().click());
    expect(rows()).toHaveLength(3);
    expect(document.body.textContent).toContain(i18n.t("tagpicker.more", { count: tags.length - 3 }));
  });
});
