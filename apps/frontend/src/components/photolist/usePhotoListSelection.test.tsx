import { PigPhoto } from "@librephotos/api-client";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { tempPigPhoto } from "../../util/util";
import { selectedCount, selectedOf, toPhotoSelection } from "./photoListSelection";
import { usePhotoListSelection } from "./usePhotoListSelection";

const photo = (n: number) =>
  PigPhoto.parse({ id: `00000000-0000-4000-8000-00000000000${n}`, image_hash: `h${n}`, aspectRatio: 1 });
const [a, b, c] = [photo(1), photo(2), photo(3)];
const placeholder = tempPigPhoto("temp-1");
const FAVORITES = { favorite: true };

let root: ReturnType<typeof createRoot>;
let latest: ReturnType<typeof usePhotoListSelection> | undefined;

function Host({ list, ready }: Readonly<{ list: PigPhoto[]; ready: boolean }>) {
  latest = usePhotoListSelection(list, undefined, FAVORITES, ready);
  return null;
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  root = createRoot(document.createElement("div"));
});
afterEach(() => act(async () => root.unmount()));

const show = (list: PigPhoto[], ready = true) => act(async () => root.render(<Host list={list} ready={ready} />));
const tick = (...photos: PigPhoto[]) => act(async () => photos.forEach(item => defined(latest).handleSelection(item)));
const sent = (total: number) => toPhotoSelection(selectedOf(defined(latest).selection, total));

describe("a photo that left the list while it was selected", () => {
  it("leaves the selection too, so no action reaches a photo that is no longer shown", async () => {
    await show([a, b, c]);
    await tick(a, b);
    await show([a, c]);

    expect(sent(2)).toEqual({ image_hashes: ["h1"] });
    expect(defined(latest).readSelection()).toBe(defined(latest).selection);
    await show([a, b, c]);
    expect(sent(3)).toEqual({ image_hashes: ["h1"] });
  });

  it("ends a selection that held nothing else", async () => {
    await show([a, b]);
    await tick(b);
    await show([a]);
    expect(defined(latest).selection.kind).toBe("off");
  });

  it("is no longer counted as left out of select all", async () => {
    await show([a, b, c]);
    await act(async () => defined(latest).dispatch({ type: "selectAll", query: FAVORITES }));
    await tick(b);
    await show([a, c]);

    const selected = selectedOf(defined(latest).selection, 2);
    expect(selectedCount(selected)).toBe(2);
  });

  it("stays left out of select all, as a list that shows only the first of many still has it on the server", async () => {
    await show([a, b]);
    await act(async () => defined(latest).dispatch({ type: "selectAll", query: FAVORITES }));
    await tick(b);
    await show([c, a]);
    expect(sent(2)).toEqual({ select_all: true, query: FAVORITES, excluded_hashes: ["h2"] });

    await show([a, b]);
    expect(defined(latest).pigSelectedItems).toEqual([a]);
    expect(selectedCount(selectedOf(defined(latest).selection, 2))).toBe(1);
  });

  it("stays selected while pages of the list are loading, as it may be on one of them", async () => {
    await show([a, b, c]);
    await tick(b);
    await show([a, placeholder, c]);
    expect(sent(3)).toEqual({ image_hashes: ["h2"] });
    await show([], false);
    expect(sent(0)).toEqual({ image_hashes: ["h2"] });
    await show([a, b, c]);
    expect(sent(3)).toEqual({ image_hashes: ["h2"] });
  });
});
