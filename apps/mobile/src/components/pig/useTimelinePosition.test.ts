import { renderHook } from "@testing-library/react-native";
import { toRows, type TimelineItem } from "./timelineRows";
import { useTimelinePosition } from "./useTimelinePosition";

const ROW = 100;
const INSET = 50;

const photos: TimelineItem[] = ["2021-02-27", "2020-05-01", "2019-09-11"].flatMap((day) =>
  Array.from({ length: 6 }, (_, i) => ({
    key: `${day}-${i}`,
    photoId: `${day}-${i}`,
    imageHash: null,
    type: "image",
    aspectRatio: 1.5,
    dominantColor: null,
    thumbhash: null,
    localUri: null,
    day,
  }))
);

function fakeList() {
  const scrollToIndex = jest.fn(async (_target: { index: number; animated: boolean; viewOffset: number }) => undefined);
  return {
    scrollToIndex,
    getLayout: (index: number) => ({ y: index * ROW, height: ROW }),
    getFirstItemOffset: () => 0,
    getAbsoluteLastScrollOffset: () => 0,
    computeVisibleIndices: () => ({ startIndex: 0, endIndex: 20 }),
  };
}

const scrolledTo = (y: number) => ({ nativeEvent: { contentOffset: { y } } });

async function setup(onTopDayChange = jest.fn()) {
  const list = fakeList();
  const listRef = { current: list };
  const props = (scale: number, scrollTarget: string | null = null) => ({
    listRef,
    rows: toRows(photos, { width: 390, scale }),
    shape: `${scale}`,
    groupBy: "day" as const,
    topInset: INSET,
    scrollTarget,
    onTopDayChange,
  });
  const hook = renderHook(useTimelinePosition, { initialProps: props(1) });
  return { list, hook, props, onTopDayChange };
}

describe("useTimelinePosition", () => {
  it("returns to the photo being looked at when the rows change size", async () => {
    const { list, hook, props } = await setup();
    hook.result.current.onScrollBeginDrag();
    hook.result.current.onScroll(scrolledTo(6 * ROW - INSET));
    const photo = props(1).rows[6].items[0].key;
    hook.rerender(props(0.5));
    const [{ index, viewOffset }] = list.scrollToIndex.mock.calls[0];
    expect(props(0.5).rows[index].items[0].key).toBe(photo);
    expect(viewOffset).toBe(-INSET);
  });

  it("does not drift when the size changes several times without a scroll", async () => {
    const { list, hook, props } = await setup();
    hook.result.current.onScrollBeginDrag();
    hook.result.current.onScroll(scrolledTo(6 * ROW - INSET));
    for (const scale of [1.8, 2.6, 0.5, 1]) {
      hook.rerender(props(scale));
      hook.result.current.onScroll(scrolledTo(2 * ROW));
    }
    expect(list.scrollToIndex).toHaveBeenLastCalledWith(expect.objectContaining({ index: 6 }));
  });

  it("stays at the top when the reader has not scrolled", async () => {
    const { list, hook, props } = await setup();
    hook.rerender(props(1.8));
    expect(list.scrollToIndex).not.toHaveBeenCalled();
  });

  it("reports the day below the floating bar, once per day", async () => {
    const { hook, onTopDayChange } = await setup();
    hook.result.current.onScroll(scrolledTo(0));
    hook.result.current.onScroll(scrolledTo(10));
    hook.result.current.onScroll(scrolledTo(4 * ROW - INSET));
    expect(onTopDayChange.mock.calls).toEqual([["2021-02-27"], ["2020-05-01"]]);
  });

  it("jumps to the scrubber's day", async () => {
    const { list, hook, props } = await setup();
    hook.rerender(props(1, "2020-05-01"));
    expect(list.scrollToIndex).toHaveBeenCalledWith(expect.objectContaining({ index: 4 }));
  });
});
