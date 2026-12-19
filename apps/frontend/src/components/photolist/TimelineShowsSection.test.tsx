import React, { act } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import { SHOW_EVERYTHING, type TimelineFilter } from "./timelineFilter";
import { TimelineShowsSection } from "./TimelineShowsSection";

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

async function render(filter: TimelineFilter, showsLabels = true) {
  const onChange = vi.fn<(change: (current: TimelineFilter) => TimelineFilter) => void>();
  const { container } = await renderInMantine(
    <TimelineShowsSection filter={filter} onChange={onChange} showsLabels={showsLabels} />
  );
  const control = (label: string) =>
    defined(
      [...container.querySelectorAll("input")].find(input => input.labels?.[0]?.textContent === label),
      `the ${label} switch`
    );
  const flip = async (label: string) => {
    await act(async () => control(label).click());
    return onChange.mock.calls.at(-1)?.[0](filter);
  };
  return { container, control, flip };
}

describe("what the timeline shows", () => {
  it("has a switch for every kind, on for what shows", async () => {
    const { container, control } = await render({ ...SHOW_EVERYTHING, hide_screenshots: true });
    expect([...container.querySelectorAll("label")].map(label => label.textContent).filter(Boolean)).toEqual([
      "Photos",
      "Videos",
      "Screenshots",
      "Documents",
      "Picks only",
      "Rejected",
    ]);
    expect(control("Photos").checked).toBe(true);
    expect(control("Screenshots").checked).toBe(false);
  });

  it("leaves picks and colour labels out while they are hidden", async () => {
    const { container } = await render({ ...SHOW_EVERYTHING, pick: "picked" }, false);
    const labels = [...container.querySelectorAll("label")].map(label => label.textContent).filter(Boolean);
    expect(labels).toEqual(["Photos", "Videos", "Screenshots", "Documents"]);
    expect(container.querySelector('button[aria-label="Red"]')).toBeNull();
  });

  it("turns each kind off and on", async () => {
    const { flip } = await render(SHOW_EVERYTHING);
    expect(await flip("Photos")).toEqual({ ...SHOW_EVERYTHING, media: "videos" });
    expect(await flip("Videos")).toEqual({ ...SHOW_EVERYTHING, media: "photos" });
    expect(await flip("Screenshots")).toEqual({ ...SHOW_EVERYTHING, hide_screenshots: true });
    expect(await flip("Documents")).toEqual({ ...SHOW_EVERYTHING, hide_documents: true });
  });

  it("does not let the last of photos and videos go, and says why", async () => {
    const { control, flip } = await render({ ...SHOW_EVERYTHING, media: "photos" });
    expect(control("Photos").getAttribute("aria-disabled")).toBe("true");
    expect(await flip("Photos")).toBeUndefined();
    expect(document.body.textContent).toContain("The timeline needs photos or videos.");
    expect(await flip("Videos")).toEqual(SHOW_EVERYTHING);
  });

  it("hides rejected photos and shows picks only", async () => {
    const { flip } = await render(SHOW_EVERYTHING);
    expect(await flip("Rejected")).toEqual({ ...SHOW_EVERYTHING, pick: "not_rejected" });
    expect(await flip("Picks only")).toEqual({ ...SHOW_EVERYTHING, pick: "picked" });
    const picked = await render({ ...SHOW_EVERYTHING, pick: "picked" });
    expect(picked.control("Picks only").checked).toBe(true);
    expect(await picked.flip("Picks only")).toEqual({ ...SHOW_EVERYTHING, pick: undefined });
  });

  it("filters by one colour label at a time", async () => {
    const onChange = vi.fn<(change: (current: TimelineFilter) => TimelineFilter) => void>();
    const filter = { ...SHOW_EVERYTHING, color_label: "red" as const };
    const { container } = await renderInMantine(
      <TimelineShowsSection filter={filter} onChange={onChange} showsLabels />
    );
    const swatch = (name: string) =>
      defined(container.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`), name);
    expect(swatch("Red").getAttribute("aria-pressed")).toBe("true");
    await act(async () => swatch("Green").click());
    expect(onChange.mock.calls.at(-1)?.[0](filter)).toEqual({ ...SHOW_EVERYTHING, color_label: "green" });
    await act(async () => swatch("Red").click());
    expect(onChange.mock.calls.at(-1)?.[0](filter)).toEqual({ ...SHOW_EVERYTHING, color_label: undefined });
  });

  it("offers a way out of an older Favorites only choice", async () => {
    const { flip } = await render({ ...SHOW_EVERYTHING, favorites: true });
    expect(await flip("Favorites only")).toEqual(SHOW_EVERYTHING);
  });
});
