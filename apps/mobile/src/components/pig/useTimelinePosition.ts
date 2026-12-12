import { useCallback, useEffect, useRef, type RefObject } from "react";
import { groupKey, type GroupBy } from "@/features/timeline/density";
import { landOnRow, topRowIndex, type ScrollableList } from "./topRow";
import { rowHasDay, rowIndexOfItem, type ListRow } from "./timelineRows";

type ScrollEvent = { nativeEvent: { contentOffset: { y: number } } };

type TimelinePosition = {
  listRef: RefObject<ScrollableList | null>;
  rows: ListRow[];
  shape: string;
  groupBy: GroupBy;
  topInset: number;
  scrollTarget: string | null;
  onScrolledToTarget?: () => void;
  onTopDayChange?: (day: string) => void;
};

export function useTimelinePosition({
  listRef,
  rows,
  shape,
  groupBy,
  topInset,
  scrollTarget,
  onScrolledToTarget,
  onTopDayChange,
}: TimelinePosition) {
  const anchor = useRef<string | null>(null);
  const dragged = useRef(false);
  const topDay = useRef<string | null>(null);
  const laidOutShape = useRef(shape);
  const jump = useRef(0);

  const jumpTo = useCallback(
    (index: number) => {
      if (!listRef.current) return;
      dragged.current = false;
      const current = ++jump.current;
      void landOnRow(listRef.current, index, topInset, () => dragged.current || jump.current !== current);
    },
    [listRef, topInset]
  );

  useEffect(() => {
    if (laidOutShape.current === shape) return;
    laidOutShape.current = shape;
    if (anchor.current === null) return;
    const index = rowIndexOfItem(rows, anchor.current);
    if (index < 0) return;
    jumpTo(index);
  }, [jumpTo, rows, shape]);

  useEffect(() => {
    if (!scrollTarget) return;
    const day = groupKey(scrollTarget, groupBy);
    const index = rows.findIndex((row) => rowHasDay(row, day));
    if (index < 0) return;
    anchor.current = rows[index].items[0].key;
    jumpTo(index);
    onScrolledToTarget?.();
  }, [jumpTo, rows, scrollTarget, groupBy, onScrolledToTarget]);

  const onScroll = (event: ScrollEvent) => {
    const list = listRef.current;
    if (!list) return;
    const { y } = event.nativeEvent.contentOffset;
    const index = topRowIndex(list, y, topInset);
    const first = index === null ? undefined : rows[index]?.items[0];
    if (!first) return;
    if (dragged.current) anchor.current = y > 0 ? first.key : null;
    if (topDay.current === first.day) return;
    topDay.current = first.day;
    onTopDayChange?.(first.day);
  };

  const onScrollBeginDrag = () => {
    dragged.current = true;
  };

  return { onScroll, onScrollBeginDrag };
}
