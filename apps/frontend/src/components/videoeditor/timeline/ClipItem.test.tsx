import type { MovieClip, MovieMedia } from "@librephotos/api-client";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ClipItem } from "./ClipItem";

const media: MovieMedia = {
  image_hash: "posterhash",
  type: "video",
  duration: 10,
  width: 1920,
  height: 1080,
  has_audio: false,
  playback_type: null,
  thumbnail_version: 3,
  trim_start: null,
  trim_end: null,
  available: true,
};

const clip: MovieClip = {
  id: "c1",
  photo_id: "4f1c2d3e-0000-4000-8000-000000000002",
  kind: "video",
  start: 0,
  end: 10,
  speed: 1,
  volume: 1,
  fit: "fit",
  dissolve: 0,
};

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function stripOf(itemMedia: MovieMedia | undefined): HTMLElement {
  host = document.createElement("div");
  document.body.append(host);
  const created = createRoot(host);
  root = created;
  act(() =>
    created.render(
      <ClipItem
        clip={clip}
        index={0}
        media={itemMedia}
        status={undefined}
        box={{ left: 0, width: 300 }}
        selected={false}
        focused={false}
        dragging={false}
        stripHeight={62}
        soundHeight={0}
        windowLeft={0}
        windowRight={0}
      />
    )
  );
  const option = host.querySelector("[role=option]");
  const strip = option?.firstElementChild;
  if (!(strip instanceof HTMLElement)) throw new Error("no strip");
  return strip;
}

describe("ClipItem", () => {
  it("shows the poster before any filmstrip frame arrives", () => {
    expect(stripOf(media).style.backgroundImage).toContain("posterhash");
  });

  it("shows no poster for a missing clip", () => {
    expect(stripOf({ ...media, available: false }).style.backgroundImage).toBe("");
  });
});
