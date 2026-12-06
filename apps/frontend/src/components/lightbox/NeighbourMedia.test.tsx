import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MediaDisplay } from "./MediaDisplay";
import { NeighbourMedia } from "./NeighbourMedia";
import { photoTurns } from "./photoTurns";

vi.mock("./MediaDisplay", () => ({
  MediaDisplay: ({ image_hash, imageCacheKey }: ComponentProps<typeof MediaDisplay>) => (
    <span>{`${image_hash} ${imageCacheKey}`}</span>
  ),
}));

const taken = {
  send: async () => ({ picturePending: false }),
  failureOf: () => "refused" as const,
  shownRevision: undefined,
  askRevision: async () => undefined,
  onNewPicture: () => {},
};

const slide = {
  id: "1",
  image_hash: "turned",
  type: "photo",
  faceLocation: null,
  handleDragStart: () => {},
};

let root: ReturnType<typeof createRoot> | undefined;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => act(() => root?.unmount()));

describe("the slide beside the photo", () => {
  it("loads the new picture of a photo that was turned", async () => {
    const container = document.createElement("div");
    root = createRoot(container);
    await act(async () => root?.render(<NeighbourMedia {...slide} />));
    const before = container.textContent;

    await act(() => photoTurns.turn("another", 90, taken));
    expect(container.textContent).toBe(before);

    await act(() => photoTurns.turn("turned", 90, taken));
    expect(container.textContent).not.toBe(before);
  });
});
