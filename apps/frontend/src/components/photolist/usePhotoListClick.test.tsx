import { PigPhoto } from "@librephotos/api-client";
import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import type { ListSelection } from "./photoListSelection";
import { usePhotoListClick } from "./usePhotoListClick";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => {} }));

const photo = (n: number) =>
  PigPhoto.parse({ id: `00000000-0000-4000-8000-00000000000${n}`, image_hash: `h${n}`, aspectRatio: 1 });
const [a, b, c, gone] = [photo(1), photo(2), photo(3), photo(4)];

function shiftClick(item: PigPhoto, picked: PigPhoto) {
  const handleSelection = vi.fn<(item: PigPhoto) => void>();
  const handleSelections = vi.fn<(items: PigPhoto[]) => void>();
  const selection: ListSelection = { kind: "some", items: [picked], keepOpen: true };
  let click: ReturnType<typeof usePhotoListClick> | undefined;
  function Host() {
    click = usePhotoListClick({
      idx2hashRef: { current: [a, b, c] },
      selectable: true,
      readSelection: () => selection,
      handleSelection,
      handleSelections,
      currentImageIndexRef: { current: 0 },
      showLightbox: () => {},
    });
    return <button type="button" onClick={event => defined(click)(event, item)} />;
  }
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() => root.render(<Host />));
  container.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
  root.unmount();
  container.remove();
  return { handleSelection, handleSelections };
}

describe("a shift-click on a photo", () => {
  it("takes in the photos from the one picked last", () => {
    expect(shiftClick(c, a).handleSelections).toHaveBeenCalledExactlyOnceWith([b, c]);
  });

  it("takes in only itself when the photo picked last is not on the list", () => {
    const { handleSelection, handleSelections } = shiftClick(c, gone);
    expect(handleSelection).toHaveBeenCalledExactlyOnceWith(c);
    expect(handleSelections).not.toHaveBeenCalled();
  });
});
