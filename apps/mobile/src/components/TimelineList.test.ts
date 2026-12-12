import { rowHasDay, toRows, type TimelineItem } from "./TimelineList";

function photos(day: string, count: number): TimelineItem[] {
  return Array.from({ length: count }, (_, i) => ({
    key: `${day}-${i}`,
    photoId: `${day}-${i}`,
    imageHash: null,
    type: "image",
    dominantColor: null,
    localUri: null,
    day,
  }));
}

describe("toRows", () => {
  it("shares one row between consecutive small days", () => {
    const rows = toRows([...photos("2021-02-27", 1), ...photos("2021-01-09", 1), ...photos("2019-09-11", 1)], 3);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("packed");
    expect(rowHasDay(rows[0], "2021-01-09")).toBe(true);
  });

  it("starts a new row when the next small day does not fit", () => {
    const rows = toRows([...photos("2021-02-27", 2), ...photos("2021-01-09", 2)], 3);
    expect(rows.map((r) => r.kind)).toEqual(["header", "row", "header", "row"]);
  });

  it("keeps a full day under its own header", () => {
    const rows = toRows([...photos("2021-02-27", 1), ...photos("2018-01-21", 4), ...photos("2016-07-24", 1)], 3);
    expect(rows.map((r) => r.kind)).toEqual(["header", "row", "header", "row", "row", "header", "row"]);
  });

  it("never packs months or years", () => {
    const rows = toRows([...photos("2021-02-27", 1), ...photos("2021-01-09", 1)], 5, "month");
    expect(rows.map((r) => r.kind)).toEqual(["header", "row", "header", "row"]);
  });
});
