import { PhotoBookDocument, type PhotoBookItem } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { radiusPx } from "../canvas/ItemFace";
import { emptyDocument } from "../document/pages";
import { findItem } from "../document/query";
import { layoutOfPage } from "../layout/layouts";
import { pageDrawing } from "../pdf/page";
import { captionDate } from "../text/caption";
import { findCaption, setFrameCaption, setFrameCaptionText } from "./frameCaption";
import { addFrame, addFrameBlock, frameCount, removeFrame, removeFrameBlock } from "./frameCount";

const A = "4f1c2d3e-0000-4000-8000-00000000000a";
const B = "4f1c2d3e-0000-4000-8000-00000000000b";
const measure = (text: string) => text.length * 10;
const aspectOf = () => 1.5;

const frame = (id: string, photo: string | null, box = { x: 20, y: 20, w: 100, h: 80 }): PhotoBookItem => ({
  id,
  kind: "photo",
  ...box,
  photo_id: photo,
  fit: "fill",
  focus_x: 0.5,
  focus_y: 0.5,
  zoom: 1,
  radius: 0,
});

const withItems = (items: PhotoBookItem[]): PhotoBookDocument => {
  const document = emptyDocument("square-30");
  return { ...document, pages: [{ id: "p1", background: "#ffffff", items }] };
};

const photo = { taken_at: "2026-07-14T10:00:00Z", place: "Lisbon", caption: "First light" };
const valid = (document: PhotoBookDocument) => expect(PhotoBookDocument.parse(document)).toEqual(document);

describe("frame caption", () => {
  it("adds one text item under the frame and finds it again by its parts", () => {
    const start = withItems([frame("f1", A)]);
    const added = setFrameCaption(start, "f1", photo, ["date", "place"], measure);
    valid(added);
    const caption = findCaption(added, "f1", photo);
    expect(caption?.parts).toEqual(["date", "place"]);
    expect(caption?.item.text).toBe(`${captionDate(photo.taken_at)} · Lisbon`);
    expect(caption?.item.y).toBeGreaterThan(100);
    expect(caption?.item.x).toBe(20);
  });

  it("updates the same item when a part is switched and removes it when none is left", () => {
    const one = setFrameCaption(withItems([frame("f1", A)]), "f1", photo, ["date"], measure);
    const id = findCaption(one, "f1", photo)?.item.id;
    const two = setFrameCaption(one, "f1", photo, ["date", "caption"], measure);
    expect(findCaption(two, "f1", photo)?.item.id).toBe(id);
    expect(findCaption(two, "f1", photo)?.parts).toEqual(["date", "caption"]);
    expect(two.pages[0]?.items).toHaveLength(2);
    const none = setFrameCaption(two, "f1", photo, [], measure);
    expect(none.pages[0]?.items).toHaveLength(1);
    expect(findCaption(none, "f1", photo)).toBeNull();
  });

  it("does not take another text or a text far below the frame for the caption", () => {
    const other: PhotoBookItem = {
      id: "t1",
      kind: "text",
      x: 20,
      y: 101.5,
      w: 100,
      h: 4,
      text: "Our summer",
      font: "sans",
      size: 9,
      colour: "#000000",
      align: "left",
      bold: false,
      italic: false,
    };
    const far = { ...other, id: "t2", text: "Lisbon", y: 160 };
    const document = withItems([frame("f1", A), other, far]);
    expect(findCaption(document, "f1", photo)).toBeNull();
    const added = setFrameCaption(document, "f1", photo, ["place"], measure);
    expect(added.pages[0]?.items).toHaveLength(4);
  });

  it("makes room above the bottom margin for a frame that reaches it", () => {
    const low = withItems([frame("f1", A, { x: 12, y: 12, w: 276, h: 276 })]);
    const added = setFrameCaption(low, "f1", photo, ["place"], measure);
    const resized = findItem(added, "f1")?.item;
    const caption = findCaption(added, "f1", photo)?.item;
    expect(resized?.h).toBeLessThan(276);
    expect((caption?.y ?? 0) + (caption?.h ?? 0)).toBeLessThanOrEqual(300 - 12 + 0.01);
  });

  it("is the same document when nothing changes", () => {
    const one = setFrameCaption(withItems([frame("f1", A)]), "f1", photo, ["date"], measure);
    expect(setFrameCaption(one, "f1", photo, ["date"], measure)).toBe(one);
    const empty = withItems([frame("f1", A)]);
    expect(setFrameCaption(empty, "f1", photo, [], measure)).toBe(empty);
  });
});

describe("frame count", () => {
  it("adds an empty frame and gives the page a layout for the new count", () => {
    const document = withItems([frame("f1", A), frame("f2", B, { x: 150, y: 20, w: 100, h: 80 })]);
    const added = addFrame(document, "p1", aspectOf);
    valid(added);
    expect(frameCount(added, "p1")).toBe(3);
    expect(layoutOfPage(added, "p1")).not.toBeNull();
    const photos = added.pages[0]?.items.flatMap(item => (item.kind === "photo" ? [item.photo_id] : []));
    expect(photos).toEqual([A, B, null]);
  });

  it("removes the last empty frame, and says why not when every frame holds a photo", () => {
    const document = withItems([frame("f1", A), frame("f2", null), frame("f3", B), frame("f4", null)]);
    const removed = removeFrame(document, "p1", aspectOf);
    expect(removed.pages[0]?.items.map(item => item.id)).toEqual(["f1", "f2", "f3"]);
    const full = withItems([frame("f1", A)]);
    expect(removeFrameBlock(full, "p1")).toBe("noEmpty");
    expect(removeFrame(full, "p1", aspectOf)).toBe(full);
  });

  it("stops at six frames", () => {
    const six = withItems(["a", "b", "c", "d", "e", "f"].map(id => frame(id, null)));
    expect(addFrameBlock(six, "p1")).toBe("most");
    expect(addFrame(six, "p1", aspectOf)).toBe(six);
  });
});

describe("typed caption", () => {
  const bare = { taken_at: null, place: null, caption: null };

  it("adds a caption typed by hand under a photo without date or place and finds it again", () => {
    const start = withItems([frame("f1", A)]);
    const added = setFrameCaptionText(start, "f1", bare, "  Grandma's garden ", measure);
    valid(added);
    const caption = findCaption(added, "f1", bare);
    expect(caption?.item.text).toBe("Grandma's garden");
    expect(caption?.parts).toEqual([]);
    const changed = setFrameCaptionText(added, "f1", bare, "The garden", measure);
    expect(findCaption(changed, "f1", bare)?.item.text).toBe("The garden");
    expect(changed.pages[0]?.items).toHaveLength(2);
    expect(setFrameCaptionText(changed, "f1", bare, " ", measure).pages[0]?.items).toHaveLength(1);
  });

  it("switching a part on replaces a typed caption", () => {
    const typed = setFrameCaptionText(withItems([frame("f1", A)]), "f1", photo, "Own words", measure);
    const switched = setFrameCaption(typed, "f1", photo, ["place"], measure);
    expect(findCaption(switched, "f1", photo)).toMatchObject({ parts: ["place"], item: { text: "Lisbon" } });
    expect(switched.pages[0]?.items).toHaveLength(2);
  });
});

describe("corners", () => {
  const photos = {
    [A]: {
      image_hash: "h",
      thumbnail_version: 1,
      width: 4000,
      height: 2000,
      taken_at: null,
      place: null,
      caption: null,
      available: true,
      focus: null,
    },
  };
  const rounded = (fit: "fit" | "fill") => ({ ...frame("f1", A), radius: 6, fit });
  const pdfRadius = (fit: "fit" | "fill") => {
    const op = pageDrawing(withItems([rounded(fit)]), 0, photos, { bleed: false, marks: false })?.ops[0];
    return op?.kind === "photo" ? op.radius : null;
  };

  it("have no effect in Fit and come back in Fill, on screen and in the PDF", () => {
    expect(radiusPx(rounded("fit"), 2)).toBe(0);
    expect(radiusPx(rounded("fill"), 2)).toBe(12);
    expect(pdfRadius("fit")).toBe(0);
    expect(pdfRadius("fill")).toBe(6);
  });
});
