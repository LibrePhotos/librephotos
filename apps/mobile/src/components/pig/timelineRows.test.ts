import { rowHasDay, rowIndexOfItem, toRows, type TimelineItem } from "./timelineRows";

const PHONE = 390;

function photos(day: string, count: number, aspectRatio = 1.5): TimelineItem[] {
  return Array.from({ length: count }, (_, i) => ({
    key: `${day}-${i}`,
    photoId: `${day}-${i}`,
    imageHash: null,
    type: "image",
    aspectRatio,
    dominantColor: null,
    thumbhash: null,
    localUri: null,
    day,
  }));
}

const kinds = (rows: ReturnType<typeof toRows>) => rows.map((row) => row.kind);

describe("toRows", () => {
  it("lets consecutive days that fit share one line", () => {
    const rows = toRows([...photos("2021-02-27", 1, 1), ...photos("2021-01-09", 1, 1)], { width: PHONE });
    expect(kinds(rows)).toEqual(["packed"]);
    expect(rowHasDay(rows[0], "2021-01-09")).toBe(true);
  });

  it("starts a new line when the next short day does not fit", () => {
    const rows = toRows([...photos("2021-02-27", 2, 1), ...photos("2021-01-09", 2, 1)], { width: PHONE });
    expect(kinds(rows)).toEqual(["header", "row", "header", "row"]);
  });

  it("leaves room for a narrow day's heading", () => {
    const [line] = toRows([...photos("2021-02-27", 1, 0.5), ...photos("2021-01-09", 1, 0.5)], { width: PHONE });
    expect(line.kind === "packed" && line.segments.every((segment) => segment.width >= 128)).toBe(true);
  });

  it("keeps a long day under its own heading", () => {
    const rows = toRows([...photos("2021-02-27", 1), ...photos("2018-01-21", 4), ...photos("2016-07-24", 1)], { width: PHONE });
    expect(kinds(rows)).toEqual(["header", "row", "header", "row", "row", "header", "row"]);
  });

  it("never shares a line between months or years", () => {
    const rows = toRows([...photos("2021-02-27", 1), ...photos("2021-01-09", 1)], { width: PHONE, scale: 1.8, groupBy: "month" });
    expect(kinds(rows)).toEqual(["header", "row", "header", "row"]);
  });

  it("keeps every photo exactly once, in order", () => {
    const items = [...photos("2021-02-27", 1), ...photos("2021-01-09", 7, 0.75), ...photos("2020-05-01", 1, 0.5), ...photos("2020-04-30", 2, 0.5)];
    for (const scale of [0.5, 1, 1.8, 2.6]) {
      const shown = toRows(items, { width: PHONE, scale }).flatMap((row) => (row.kind === "header" ? [] : row.items));
      expect(shown).toEqual(items);
    }
  });
});

describe("rowIndexOfItem", () => {
  const rows = toRows(photos("2018-01-21", 6), { width: PHONE });

  it("finds a day's heading from its first photo, and a later photo in its row", () => {
    expect(rowIndexOfItem(rows, "2018-01-21-0")).toBe(0);
    expect(rowIndexOfItem(rows, "2018-01-21-3")).toBe(2);
    expect(rowIndexOfItem(rows, "gone")).toBe(-1);
  });
});
