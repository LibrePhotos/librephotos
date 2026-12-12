import { useMemo, useRef } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useTranslation } from "react-i18next";
import { mediaHeaders } from "@librephotos/api-client";
import { formatDayHeading, formatMonthHeading } from "@/lib/format";
import { UNDATED_DAY, type GroupBy } from "@/features/timeline/density";
import { noteScroll } from "@/sync/activity";
import type { GridItem } from "./PhotoTile";
import { PhotoRow, type TileProps } from "./pig/PhotoRow";
import { SHARED_LINE_GAP, toRows, type ListRow, type TimelineItem } from "./pig/timelineRows";
import { useTimelinePosition } from "./pig/useTimelinePosition";
import { Icon } from "./Icon";
import { useTheme } from "@/theme";

export { UNDATED_DAY };
export type { TimelineItem } from "./pig/timelineRows";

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
  scale = 1,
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
  scale?: number;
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
  const headers = useMemo(() => mediaHeaders(accessToken), [accessToken]);
  const rows = useMemo(() => toRows(items, { width, scale, groupBy }), [items, width, scale, groupBy]);
  const listRef = useRef<FlashListRef<ListRow>>(null);

  const shape = `${width}-${scale}-${groupBy}`;
  const position = useTimelinePosition({ listRef, rows, shape, groupBy, topInset, scrollTarget, onScrolledToTarget, onTopDayChange });

  // Section headers used to print the raw `bucket_day` key ("2026-07-24").
  // The testID keeps the key so tests and scroll targets stay stable.
  const dayLabels = useMemo(
    () => ({ today: t("date.today"), yesterday: t("date.yesterday") }),
    [t]
  );

  const tileProps: TileProps = {
    serverAddress,
    headers,
    onPress: onPressItem,
    onLongPress: onLongPressItem,
    selectionActive,
    isSelected,
  };

  return (
    <FlashList
      ref={listRef}
      testID={testID}
      data={rows}
      keyExtractor={(r) => r.key}
      getItemType={(r) => r.kind}
      // The scan's back-off signal. `onScroll` fires throughout a drag *and* its
      // momentum, so it keeps the interaction window alive for the whole gesture
      // — unlike a touch-start sniffer, which a native ScrollView never reports
      // for the frames that actually matter.
      onScroll={(event) => {
        noteScroll();
        onScrollActivity?.();
        position.onScroll(event);
      }}
      onScrollBeginDrag={position.onScrollBeginDrag}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      extraData={`${selectionActive}-${shape}`}
      contentContainerStyle={topInset > 0 ? { paddingTop: topInset } : undefined}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={ListEmptyComponent}
      renderItem={({ item: row }) => {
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
            <View style={{ flexDirection: "row", gap: SHARED_LINE_GAP }}>
              {row.segments.map((segment) => (
                <View key={segment.day} style={{ width: segment.width }}>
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
                  <PhotoRow photos={segment.photos} tileProps={tileProps} />
                </View>
              ))}
            </View>
          );
        }
        return <PhotoRow photos={row.photos} tileProps={tileProps} />;
      }}
    />
  );
}
