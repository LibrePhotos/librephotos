import { landOnRow, topRowIndex, type ListGeometry } from "./topRow";

const ROW = 100;
const HEADER = 250;

function list(rows: number, startIndex: number, endIndex: number): ListGeometry {
  return {
    getLayout: (index) => (index < rows ? { y: index * ROW, height: ROW } : undefined),
    getFirstItemOffset: () => HEADER,
    computeVisibleIndices: () => ({ startIndex, endIndex }),
  };
}

describe("topRowIndex", () => {
  it("skips the rows hidden behind the floating bar", () => {
    expect(topRowIndex(list(20, 2, 9), HEADER + 200, 0)).toBe(2);
    expect(topRowIndex(list(20, 2, 9), HEADER + 200, 150)).toBe(3);
  });

  it("names the row a jump just placed under the bar", () => {
    expect(topRowIndex(list(20, 3, 9), HEADER + 500 - 150, 150)).toBe(5);
  });

  it("starts at the first row while the header is on screen", () => {
    expect(topRowIndex(list(20, 0, 5), 0, 0)).toBe(0);
  });

  it("names nothing without measured rows", () => {
    expect(topRowIndex(list(0, -1, -1), 0, 0)).toBeNull();
  });
});

describe("landOnRow", () => {
  function scroller(landings: number[]) {
    let offset = 0;
    const scrollToIndex = jest.fn(async (_target: { index: number; animated: boolean; viewOffset: number }) => {
      offset = landings.shift() ?? offset;
    });
    return { ...list(20, 0, 5), scrollToIndex, getAbsoluteLastScrollOffset: () => offset };
  }
  const WANTED = HEADER + 3 * ROW - 50;

  it("corrects a jump that landed short because the rows were not measured yet", async () => {
    const target = scroller([120, WANTED]);
    await landOnRow(target, 3, 50, () => false);
    expect(target.scrollToIndex).toHaveBeenCalledTimes(2);
  });

  it("jumps once when it lands on the row", async () => {
    const target = scroller([WANTED]);
    await landOnRow(target, 3, 50, () => false);
    expect(target.scrollToIndex).toHaveBeenCalledTimes(1);
  });

  it("gives up after two corrections, as at the end of the list", async () => {
    const target = scroller([120]);
    await landOnRow(target, 3, 50, () => false);
    expect(target.scrollToIndex).toHaveBeenCalledTimes(3);
  });

  it("leaves the list alone once the reader drags it", async () => {
    const target = scroller([120, WANTED]);
    await landOnRow(target, 3, 50, () => true);
    expect(target.scrollToIndex).toHaveBeenCalledTimes(1);
  });
});
