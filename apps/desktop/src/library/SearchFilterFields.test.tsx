import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { extensionError } from "./ExtensionFilter";
import { NO_SEARCH_FILTERS, type SearchFilters } from "./searchModel";
import { FilterPanel } from "./SearchFilterPanel";
import { rangeError, type RangeField } from "./searchRanges";

vi.mock("./api", () => ({ libraryMetadataValues: () => Promise.resolve([]) }));
vi.mock("./serverSearch", () => ({ serverImage: () => "", serverMetadataValues: () => Promise.resolve([]) }));
vi.mock("./useSearchSuggestions", () => ({ useServerLists: () => ({ loaded: null }) }));

function PanelHarness({ shown }: { shown: RangeField["id"] | "extension" }) {
  const [filters, setFilters] = useState<SearchFilters>(NO_SEARCH_FILTERS);
  return (
    <>
      <FilterPanel filters={filters} onChange={setFilters} connected={false} account={null} />
      <output data-testid="applied">{JSON.stringify(filters[shown] ?? null)}</output>
      <button type="button" data-testid="outside-clear" onClick={() => setFilters(f => ({ ...f, [shown]: undefined }))} />
      <button type="button" data-testid="outside-set" onClick={() => setFilters(f => ({ ...f, iso: { min: 800, max: 3200 } }))} />
    </>
  );
}

const RangeHarness = ({ id }: { id: RangeField["id"] }) => <PanelHarness shown={id} />;
const ExtensionHarness = () => <PanelHarness shown="extension" />;

let host: HTMLDivElement;
let root: Root;

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function byTestId<T extends HTMLElement>(id: string, type: { new (): T }): T {
  const found = host.querySelector(`[data-testid="${id}"]`);
  if (!(found instanceof type)) throw new Error(`no ${id}`);
  return found;
}

const input = (id: string) => byTestId(id, HTMLInputElement);
const applied = () => byTestId("applied", HTMLOutputElement).textContent;

function typeInto(target: HTMLInputElement, text: string) {
  act(() => {
    target.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(target: HTMLInputElement, key: string) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
}

function moveFocusTo(target: HTMLElement) {
  act(() => target.focus());
}

function click(id: string) {
  act(() => byTestId(id, HTMLButtonElement).click());
}

describe("a range field", () => {
  it("keeps focus on Max after applying Min on the way there", () => {
    act(() => root.render(<RangeHarness id="iso" />));
    const max = input("search-filter-iso-max");
    typeInto(input("search-filter-iso-min"), "100");
    moveFocusTo(max);
    expect(applied()).toBe(JSON.stringify({ min: 100 }));
    expect(document.activeElement).toBe(max);
    expect(max.isConnected).toBe(true);
  });

  it("keeps focus on the field Enter applied", () => {
    act(() => root.render(<RangeHarness id="aperture" />));
    const max = input("search-filter-aperture-max");
    typeInto(max, "f/2.8");
    press(max, "Enter");
    expect(applied()).toBe(JSON.stringify({ max: 2.8 }));
    expect(document.activeElement).toBe(max);
  });

  it("shows what changed outside, a removed chip", () => {
    act(() => root.render(<RangeHarness id="iso" />));
    click("outside-set");
    expect(input("search-filter-iso-min").value).toBe("800");
    expect(input("search-filter-iso-max").value).toBe("3200");
    click("outside-clear");
    expect(input("search-filter-iso-min").value).toBe("");
    expect(input("search-filter-iso-max").value).toBe("");
  });

  it("tells a non-number apart from a lowest value above the highest", () => {
    act(() => root.render(<RangeHarness id="aperture" />));
    const min = input("search-filter-aperture-min");
    const max = input("search-filter-aperture-max");
    typeInto(min, "wide");
    moveFocusTo(max);
    expect(host.textContent).toContain("A number like 2.8");
    expect(applied()).toBe("null");
    typeInto(min, "8");
    typeInto(max, "2.8");
    moveFocusTo(min);
    expect(host.textContent).toContain(rangeError());
    expect(host.textContent).not.toContain("A number like 2.8");
    expect(applied()).toBe(JSON.stringify({ min: 8 }));
  });

  it("keeps the error of an end a preset left unread", () => {
    act(() => root.render(<RangeHarness id="iso" />));
    const min = input("search-filter-iso-min");
    typeInto(min, "abc");
    moveFocusTo(input("search-filter-iso-max"));
    expect(host.textContent).toContain("A number like 400");
    const preset = [...host.querySelectorAll("button")].find(b => b.textContent === "Up to 400");
    act(() => preset?.click());
    expect(applied()).toBe(JSON.stringify({ max: 400 }));
    expect(min.value).toBe("abc");
    expect(host.textContent).toContain("A number like 400");
  });

  it("reads grouped ISO values", () => {
    act(() => root.render(<RangeHarness id="iso" />));
    const min = input("search-filter-iso-min");
    typeInto(min, "1.600");
    press(min, "Enter");
    expect(applied()).toBe(JSON.stringify({ min: 1600 }));
  });
});

describe("Clear all", () => {
  it("empties the fields it cleared", () => {
    act(() => root.render(<RangeHarness id="focal" />));
    const min = input("search-filter-focal-min");
    typeInto(min, "35 mm");
    press(min, "Enter");
    expect(applied()).toBe(JSON.stringify({ min: 35 }));
    const clear = [...host.querySelectorAll("button")].find(b => b.textContent === "Clear all");
    act(() => clear?.click());
    expect(input("search-filter-focal-min").value).toBe("");
  });
});

describe("the extension field", () => {
  it("says what it takes instead of dropping what it cannot read", () => {
    act(() => root.render(<ExtensionHarness />));
    const ext = input("search-filter-extension");
    typeInto(ext, "raw files");
    press(ext, "Enter");
    expect(host.textContent).toContain(extensionError());
    expect(ext.value).toBe("raw files");
    expect(applied()).toBe("null");
    typeInto(ext, ".CR3");
    press(ext, "Enter");
    expect(applied()).toBe(JSON.stringify("cr3"));
    expect(ext.value).toBe("cr3");
    expect(host.textContent).not.toContain(extensionError());
    expect(document.activeElement).toBe(ext);
  });

  it("shows a filter removed outside", () => {
    act(() => root.render(<ExtensionHarness />));
    const ext = input("search-filter-extension");
    typeInto(ext, "nef");
    press(ext, "Enter");
    expect(document.activeElement).toBe(ext);
    click("outside-clear");
    expect(input("search-filter-extension").value).toBe("");
  });
});
