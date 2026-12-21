import { describe, expect, it } from "vitest";
import {
  buildFaceGridRows,
  cardHeight,
  cardWidth,
  cardWidths,
  faceGridLayout,
  faceRowHeights,
  faceRowKinds,
  headerRowHeight,
  layoutWidthOf,
  pinnableGroups,
  pinnedAt,
} from "./faceGridRows";
import type { GridRows } from "./hooks/useVirtualizedGrid";

const group = (id: number, faceCount: number) => ({
  id,
  name: `Group ${id}`,
  kind: "CLUSTER",
  face_count: faceCount,
  faces: Array.from({ length: faceCount }, (_unused, index) => ({
    id: index,
    image: null,
    face_url: null,
    photo: "",
    person: id,
    isTemp: true,
  })),
});

const FROM_ANNA = { from: { id: 1, username: "anna", first_name: "Anna", last_name: "Keller" }, existing: null };
const NOTHING = new Set<number>();
const DESKTOP = faceGridLayout(layoutWidthOf(1200));
const PHONE = faceGridLayout(layoutWidthOf(366));
const shape = (rows: GridRows) => rows.map(row => row.map(cell => ("name" in cell ? cell.name : "face")).join(","));

describe("the faces grid's sizes", () => {
  it("fills the desktop width with one even grid of faces at least as large as the old pairs", () => {
    expect(DESKTOP).toMatchObject({ width: 1184, columns: 10, faceSize: 112, cardFaceSize: 112, padding: 12 });
  });

  it("keeps four faces across a phone, with 8px inside a group and 12px between groups", () => {
    expect(PHONE).toMatchObject({ width: 366, columns: 4, faceSize: 84, padding: 8, groupGap: 12 });
    expect(faceGridLayout(378).faceSize).toBe(87);
  });

  it("fits two cards of two faces side by side on a phone", () => {
    expect(2 * cardWidth(PHONE, 2) + PHONE.groupGap).toBeLessThanOrEqual(PHONE.width);
    expect(cardWidth(PHONE, 1)).toBe(cardWidth(PHONE, 2));
  });

  it("never lays a group out wider than the grid, nor its faces past 128px", () => {
    for (let width = 320; width <= 2600; width += 7) {
      const layout = faceGridLayout(width);
      const band = layout.columns * layout.faceSize + (layout.columns - 1) * 4 + 2 * (1 + layout.padding);
      expect(band).toBeLessThanOrEqual(width);
      expect(cardWidth(layout, layout.columns)).toBeLessThanOrEqual(width);
      expect(layout.faceSize).toBeLessThanOrEqual(128);
      expect(layout.cardFaceSize).toBeLessThanOrEqual(layout.faceSize);
    }
  });

  it("sizes a card on the open groups' column pitch, two faces wide at least", () => {
    expect([1, 2, 3, 4, 6, 10, 12].map(count => cardWidth(DESKTOP, count))).toEqual([
      254, 254, 370, 486, 718, 1182, 1182,
    ]);
    expect(cardWidth(DESKTOP, 3) - cardWidth(DESKTOP, 2)).toBe(DESKTOP.faceSize + 4);
  });

  it("stretches a row of cards to the right edge when that adds at most a face's width to each card", () => {
    const widths = cardWidths(DESKTOP, [4, 4]);
    expect(widths).toEqual([584, 584]);
    expect(widths.reduce((sum, width) => sum + width, 0) + DESKTOP.groupGap).toBe(DESKTOP.width);
    const four = cardWidths(DESKTOP, [2, 3, 2, 2]);
    expect(four.reduce((sum, width) => sum + width, 0) + 3 * DESKTOP.groupGap).toBe(DESKTOP.width);
  });

  it("leaves a row short rather than pad a card with more than a face's width of nothing", () => {
    expect(cardWidths(DESKTOP, [6])).toEqual([718]);
    expect(cardWidths(DESKTOP, [4, 2])).toEqual([486, 254]);
  });

  it("always ends a phone's rows of cards at the right edge, where a line holds four faces", () => {
    expect(cardWidths(PHONE, [2])).toEqual([PHONE.width]);
    expect(cardWidths(PHONE, [2, 2]).reduce((sum, width) => sum + width, 0) + PHONE.groupGap).toBe(PHONE.width);
  });
});

describe("the faces grid's rows", () => {
  it("packs groups that fit on one line into rows of cards, in their order", () => {
    const groups = [group(1, 2), group(2, 1), group(3, 4), group(4, 2), group(5, 3)];
    const rows = buildFaceGridRows(groups, DESKTOP, NOTHING);

    expect(shape(rows)).toEqual([
      "Group 1,face,face,Group 2,face,Group 3,face,face,face,face",
      "Group 4,face,face,Group 5,face,face,face",
    ]);
    expect(faceRowKinds(rows)).toEqual(["tiles", "tiles"]);
  });

  it("shows an open group whose faces fit on one line as a card of all its faces", () => {
    const rows = buildFaceGridRows([group(1, 6), group(2, 4)], DESKTOP, NOTHING);

    expect(shape(rows)).toEqual(["Group 1,face,face,face,face,face,face", "Group 2,face,face,face,face"]);
    expect(faceRowKinds(rows)).toEqual(["tiles", "tiles"]);
  });

  it("opens a group with more faces than a line holds into a header and rows of its faces", () => {
    const rows = buildFaceGridRows([group(1, 2), group(2, 23), group(3, 1)], DESKTOP, NOTHING);

    expect(rows.map(row => row.length)).toEqual([3, 1, 10, 10, 3, 2]);
    expect(faceRowKinds(rows)).toEqual(["tiles", "header", "faces", "faces", "lastFaces", "tiles"]);
  });

  it("folds a big group into a card of its first four faces, between the other cards", () => {
    const folded = new Set([2]);
    const rows = buildFaceGridRows([group(1, 2), group(2, 23), group(3, 2)], DESKTOP, folded);

    expect(shape(rows)).toEqual(["Group 1,face,face,Group 2,face,face,face,face,Group 3,face,face"]);
  });

  it("gives every row the height the CSS draws it at, with one header height for cards and open groups", () => {
    const rows = buildFaceGridRows([group(1, 1), group(2, 16), group(3, 4)], DESKTOP, NOTHING);

    expect(faceRowKinds(rows)).toEqual(["tiles", "header", "faces", "lastFaces", "tiles"]);
    expect(cardHeight(DESKTOP, [{}])).toBe(1 + 12 + 32 + 8 + 112 + 12 + 1);
    expect(headerRowHeight(DESKTOP, {})).toBe(1 + 12 + 32 + 8);
    expect(faceRowHeights(rows, DESKTOP)).toEqual([178 + 16, 53, 112 + 4, 112 + 12 + 1 + 16, 178 + 16]);
  });

  it("gives a name from someone else a line for larger buttons, and a phone two lines for the name", () => {
    const shared = (id: number, count: number) => ({ ...group(id, count), sharedName: FROM_ANNA });
    const card = (layout: typeof DESKTOP, line: number) =>
      2 + 2 * layout.padding + line + 8 + layout.cardFaceSize + layout.groupGap;
    const mixed = buildFaceGridRows([shared(1, 1), group(2, 2), shared(3, 16)], DESKTOP, NOTHING);

    expect(faceRowHeights(mixed, DESKTOP).slice(0, 2)).toEqual([card(DESKTOP, 36), 1 + 12 + 36 + 8]);
    expect(faceRowHeights(buildFaceGridRows([shared(1, 1)], PHONE, NOTHING), PHONE)).toEqual([card(PHONE, 52)]);
    expect(faceRowHeights(buildFaceGridRows([group(1, 1)], PHONE, NOTHING), PHONE)).toEqual([card(PHONE, 32)]);
  });

  it("puts 4px between an open group's lines of faces", () => {
    const rows = buildFaceGridRows([group(1, 12)], PHONE, NOTHING);

    expect(faceRowKinds(rows)).toEqual(["header", "faces", "faces", "lastFaces"]);
    expect(faceRowHeights(rows, PHONE)).toEqual([1 + 8 + 32 + 8, 84 + 4, 84 + 4, 84 + 8 + 1 + 12]);
  });

  it("makes every card in a row the same height, whatever its face count", () => {
    const one = buildFaceGridRows([group(1, 1)], DESKTOP, NOTHING);
    const four = buildFaceGridRows([group(1, 4)], DESKTOP, NOTHING);

    expect(faceRowHeights(one, DESKTOP)).toEqual(faceRowHeights(four, DESKTOP));
  });
});

describe("the pinned header of an open group", () => {
  const rows = buildFaceGridRows([group(1, 1), group(2, 16), group(3, 4)], DESKTOP, NOTHING);
  const spans = pinnableGroups(rows, faceRowKinds(rows), faceRowHeights(rows, DESKTOP), DESKTOP);

  it("spans an open group from its header to its bottom border, and never a card", () => {
    expect(spans.map(span => [span.group.id, span.top, span.bottom])).toEqual([[2, 194, 194 + 53 + 116 + 125]]);
  });

  it("pins the header once its own row starts to scroll out, while the group's faces are on screen", () => {
    expect(pinnedAt(spans, 0, DESKTOP)).toBeNull();
    expect(pinnedAt(spans, 194, DESKTOP)).toBeNull();
    expect(pinnedAt(spans, 195, DESKTOP)).toMatchObject({ group: { id: 2 }, offset: 0 });
    expect(pinnedAt(spans, 400, DESKTOP)).toMatchObject({ group: { id: 2 }, offset: 0 });
  });

  it("is pushed up by the group's bottom edge, then released", () => {
    expect(pinnedAt(spans, 488 - 53, DESKTOP)).toMatchObject({ offset: 0 });
    expect(pinnedAt(spans, 488 - 20, DESKTOP)).toMatchObject({ offset: -33 });
    expect(pinnedAt(spans, 488, DESKTOP)).toBeNull();
  });
});
