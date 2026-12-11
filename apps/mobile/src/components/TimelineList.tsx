import { useEffect, useMemo, useRef } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { FlashList, type FlashListRef, type ViewToken } from "@shopify/flash-list";
import { useTranslation } from "react-i18next";
import { mediaHeaders } from "@librephotos/api-client";
import { formatDayHeading, formatMonthHeading } from "@/lib/format";
import { groupKey, UNDATED_DAY, type GroupBy } from "@/features/timeline/density";
import { noteScroll } from "@/sync/activity";
import { GRID_GAP as GAP, PhotoTile, tileSize, type GridItem } from "./PhotoTile";
import { Icon } from "./Icon";
import { useTheme } from "@/theme";

export type TimelineItem = GridItem & { day: string };

export { UNDATED_DAY };

type DaySegment = { day: string; items: TimelineItem[] };
/** A header's `day` is the group key: a day, a month (`YYYY-MM`) or a year. */
type ListRow =
  | { kind: "header"; day: string; key: string; items: TimelineItem[] }
  | { kind: "row"; items: TimelineItem[]; key: string }
  | { kind: "packed"; segments: DaySegment[]; items: TimelineItem[]; key: string };

/** Group day-ordered items into header rows + rows of `columns` photos. */
export function toRows(items: TimelineItem[], columns = 3, groupBy: GroupBy = "day"): ListRow[] {
  const groups: DaySegment[] = [];
  for (const item of items) {
    const g = groupKey(item.day, groupBy);
    const last = groups[groups.length - 1];
    if (last && last.day === g) last.items.push(item);
    else groups.push({ day: g, items: [item] });
  }
  const rows: ListRow[] = [];
  let packed: DaySegment[] = [];
  const flushPacked = () => {
    if (packed.length === 1) pushGroup(packed[0]);
    else if (packed.length > 1) {
      const all = packed.flatMap((segment) => segment.items);
      rows.push({ kind: "packed", segments: packed, items: all, key: `p-${packed[0].day}` });
    }
    packed = [];
  };
  const pushGroup = (group: DaySegment) => {
    rows.push({ kind: "header", day: group.day, key: `h-${group.day}`, items: group.items });
    for (let i = 0; i < group.items.length; i += columns) {
      const chunk = group.items.slice(i, i + columns);
      rows.push({ kind: "row", items: chunk, key: `row-${chunk[0].key}` });
    }
  };
  for (const group of groups) {
    const small = groupBy === "day" && group.items.length < columns;
    if (!small) {
      flushPacked();
      pushGroup(group);
      continue;
    }
    const used = packed.reduce((n, segment) => n + segment.items.length, 0);
    if (used + group.items.length > columns) flushPacked();
    packed.push(group);
  }
  flushPacked();
  return rows;
}

export function rowHasDay(row: ListRow, day: string): boolean {
  if (row.kind === "header") return row.day === day;
  return row.kind === "packed" && row.segments.some((segment) => segment.day === day);
}

/**
 * The photos timeline: day section headers over a 3-column grid, from the
 * SQLite mirror. A single vertical FlashList renders header rows and photo rows,
 * so day headers span full width without grid-spanning hacks and 100k-item
 * timelines stay smooth.
 */
export function TimelineList({
  items,
  serverAddress,
  accessToken,
  onPressItem,
  onLongPressItem,
  onToggleDay,
  selectionActive = false,
  isSelected,
  onEndReached,
  ListHeaderComponent,
  ListEmptyComponent,
  topInset = 0,
  columns = 3,
  groupBy = "day",
  scrollTarget = null,
  onScrolledToTarget,
  onTopDayChange,
  onScrollActivity,
  addedDates = false,
  testID = "timeline-list",
}: {
  items: TimelineItem[];
  serverAddress: string;
  accessToken: string | null;
  onPressItem?: (item: GridItem) => void;
  onLongPressItem?: (item: GridItem) => void;
  /** Select/deselect a whole day section (from its header). */
  onToggleDay?: (items: GridItem[]) => void;
  selectionActive?: boolean;
  isSelected?: (key: string) => boolean;
  onEndReached?: () => void;
  ListHeaderComponent?: React.ComponentType | React.ReactElement | null;
  ListEmptyComponent?: React.ComponentType | React.ReactElement | null;
  /** Room left above the first row for a floating top bar. */
  topInset?: number;
  /** Photos per row and how they are grouped (the pinch density). */
  columns?: number;
  groupBy?: GroupBy;
  /** A day to jump to (the scrubber); the list scrolls there once it is loaded. */
  scrollTarget?: string | null;
  onScrolledToTarget?: () => void;
  /** The day of the first row on screen, as the user scrolls. */
  onTopDayChange?: (day: string) => void;
  onScrollActivity?: () => void;
  addedDates?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { width } = useWindowDimensions();
  const size = tileSize(width, columns);
  const headers = useMemo(() => mediaHeaders(accessToken), [accessToken]);
  const rows = useMemo(() => toRows(items, columns, groupBy), [items, columns, groupBy]);
  const listRef = useRef<FlashListRef<ListRow>>(null);

  useEffect(() => {
    if (!scrollTarget) return;
    const target = groupKey(scrollTarget, groupBy);
    const index = rows.findIndex((r) => rowHasDay(r, target));
    if (index < 0) return; // not loaded yet; the caller grows the window
    // Land the day's header just below the floating top bar, not under it.
    // FlashList 2 adds viewOffset to the scroll position (FlatList subtracts
    // it), so moving the header down the screen takes a negative offset.
    void listRef.current?.scrollToIndex({ index, animated: false, viewOffset: -topInset });
    onScrolledToTarget?.();
  }, [scrollTarget, rows, onScrolledToTarget, topInset, groupBy]);

  const onViewableItemsChanged = useMemo(
    () =>
      onTopDayChange
        ? ({ viewableItems }: { viewableItems: ViewToken<ListRow>[] }) => {
            const top = viewableItems.find((v) => v.item != null)?.item;
            // A header's key is a month or year at the coarser densities; its
            // first photo always names the day.
            const day = top?.items[0]?.day;
            if (day) onTopDayChange(day);
          }
        : undefined,
    [onTopDayChange]
  );
  // Section headers used to print the raw `bucket_day` key ("2026-07-24").
  // The testID keeps the key so tests and scroll targets stay stable.
  const dayLabels = useMemo(
    () => ({ today: t("date.today"), yesterday: t("date.yesterday") }),
    [t]
  );

  return (
    <FlashList
      ref={listRef}
      testID={testID}
      onViewableItemsChanged={onViewableItemsChanged}
      data={rows}
      keyExtractor={(r) => r.key}
      getItemType={(r) => r.kind}
      // The scan's back-off signal. `onScroll` fires throughout a drag *and* its
      // momentum, so it keeps the interaction window alive for the whole gesture
      // — unlike a touch-start sniffer, which a native ScrollView never reports
      // for the frames that actually matter.
      onScroll={() => {
        noteScroll();
        onScrollActivity?.();
      }}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      extraData={`${selectionActive}-${columns}-${groupBy}`}
      contentContainerStyle={topInset > 0 ? { paddingTop: topInset } : undefined}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={ListEmptyComponent}
      renderItem={({ item: row }) => {
        const tile = (item: TimelineItem) => (
          <PhotoTile
            key={item.key}
            item={item}
            size={size}
            serverAddress={serverAddress}
            headers={headers}
            onPress={onPressItem}
            onLongPress={onLongPressItem}
            selectionActive={selectionActive}
            selected={isSelected ? isSelected(item.key) : false}
          />
        );
        const allSelected = (dayItems: TimelineItem[]) => !!isSelected && dayItems.every((i) => isSelected(i.key));
        const label = (day: string, compact = false) =>
          day === UNDATED_DAY
            ? t("viewer.withoutTimestamp")
            : groupBy === "year"
              ? day
              : groupBy === "month"
                ? formatMonthHeading(day, { locale: i18n.language })
                : addedDates
                  ? t("library.addedOn", { date: formatDayHeading(day, { locale: i18n.language, weekday: false }) })
                  : formatDayHeading(day, { locale: i18n.language, labels: dayLabels, weekday: !compact });
        if (row.kind === "header") {
          return (
            <Pressable
              testID={`section-${row.day}`}
              onPress={selectionActive && onToggleDay ? () => onToggleDay(row.items) : undefined}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingTop: 16, paddingBottom: 8 }}
            >
              {selectionActive ? (
                <Icon
                  testID={`section-select-${row.day}`}
                  name={allSelected(row.items) ? "checkCircle" : "circle"}
                  size={20}
                  color={allSelected(row.items) ? theme.brand : theme.muted}
                />
              ) : null}
              <Text style={{ color: theme.text, fontWeight: groupBy === "day" ? "600" : "700", fontSize: groupBy === "year" ? 22 : groupBy === "month" ? 17 : 15 }}>
                {label(row.day, selectionActive)}
              </Text>
            </Pressable>
          );
        }
        if (row.kind === "packed") {
          return (
            <View style={{ flexDirection: "row", gap: GAP, marginBottom: GAP }}>
              {row.segments.map((segment) => (
                <View key={segment.day} style={{ width: segment.items.length * size + (segment.items.length - 1) * GAP }}>
                  <Pressable
                    testID={`section-${segment.day}`}
                    onPress={selectionActive && onToggleDay ? () => onToggleDay(segment.items) : undefined}
                    style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 12, paddingTop: 16, paddingBottom: 8 }}
                  >
                    {selectionActive ? (
                      <Icon
                        testID={`section-select-${segment.day}`}
                        name={allSelected(segment.items) ? "checkCircle" : "circle"}
                        size={20}
                        color={allSelected(segment.items) ? theme.brand : theme.muted}
                      />
                    ) : null}
                    <Text numberOfLines={1} style={{ flex: 1, color: theme.text, fontWeight: "600", fontSize: 13 }}>
                      {label(segment.day, selectionActive)}
                    </Text>
                  </Pressable>
                  <View style={{ flexDirection: "row", gap: GAP }}>{segment.items.map(tile)}</View>
                </View>
              ))}
            </View>
          );
        }
        return <View style={{ flexDirection: "row", gap: GAP, marginBottom: GAP }}>{row.items.map(tile)}</View>;
      }}
    />
  );
}
