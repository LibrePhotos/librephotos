import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { TimelineList } from "@/components/TimelineList";
import { FloatingTopBar, TopBarButton, useTopBarInset } from "@/components/FloatingTopBar";
import { useUserSelfDetailsQuery } from "@librephotos/api-client";
import { isTimelineFilterActive } from "@librephotos/local-db";
import { TimelineScrubber } from "@/components/TimelineScrubber";
import { photosBefore, scrubberIndex } from "@/components/scrubberMath";
import { TimelineFilterSheet } from "./TimelineFilterSheet";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { DENSITIES, levelAfterPinch, UNDATED_DAY, useDensityStore } from "./density";
import { fromServerDefault, useTimelineFilterStore } from "./timelineFilter";
import type { GridItem } from "@/components/PhotoTile";
import { MemoriesCard } from "@/features/memories/MemoriesCard";
import { RewindAutoOpen } from "@/features/rewind/RewindAutoOpen";
import { useMirrorTimeline, useTimelineBuckets, useUndatedCount } from "./useMirrorTimeline";
import { useGridSelection } from "@/features/selection/useGridSelection";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { useDb } from "@/db/provider";
import { useAuthStore } from "@/stores/auth";
import { runSync } from "@/sync/run";
import { useTheme } from "@/theme";
import { photoRoute } from "@/features/viewer/route";

/**
 * The photos timeline, rendered from SQLite via a live query (day section
 * headers + 3-column grid). Pull-to-refresh runs a forced delta sync (not a full
 * re-seed). Tapping a photo opens the full-screen viewer by hash.
 */
export function TimelineScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const db = useDb();
  const token = useAccessToken();
  const base = serverAddress();
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const savedDefault = useMemo(
    () => fromServerDefault(user.data?.default_timeline_filter),
    [user.data?.default_timeline_filter]
  );
  const filter = useTimelineFilterStore((s) => s.filter);
  const setFilter = useTimelineFilterStore((s) => s.setFilter);
  const adoptDefault = useTimelineFilterStore((s) => s.adoptDefault);
  useEffect(() => {
    if (user.data) adoptDefault(savedDefault);
  }, [user.data, savedDefault, adoptDefault]);
  const showMemories = user.data === undefined ? user.isError : user.data.show_memories_in_timeline !== false;
  const [filterOpen, setFilterOpen] = useState(false);
  const densityLevel = useDensityStore((s) => s.level);
  const setDensityLevel = useDensityStore((s) => s.setLevel);
  const density = DENSITIES[densityLevel];
  // Two fingers change the grid one step per pinch: out for bigger photos by
  // day, in for small tiles by month, then by year. One finger still scrolls.
  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onEnd((e) => {
      const next = levelAfterPinch(densityLevel, e.scale);
      if (next !== densityLevel) setDensityLevel(next);
    });
  const filtered = isTimelineFilterActive(filter);
  const { items, loading, loadMore, loadAtLeast } = useMirrorTimeline(filter);
  const { buckets } = useTimelineBuckets(filter);
  const undatedCount = useUndatedCount(filter);
  const total = useMemo(() => buckets.reduce((sum, bucket) => sum + bucket.count, 0) + undatedCount, [buckets, undatedCount]);
  const dayCount = buckets.length + (undatedCount > 0 ? 1 : 0);

  // Scrubber: the day at the top of the screen, a pending jump, and whether
  // the list moved recently (the handle fades out when the timeline is still).
  const [topDay, setTopDay] = useState<string | null>(null);
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  const [scrolling, setScrolling] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onScrollActivity = useCallback(() => {
    setScrolling(true);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setScrolling(false), 1500);
  }, []);
  useEffect(() => () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
  }, []);
  const scrubTo = useCallback(
    (day: string) => {
      // Load everything up to that day first; the list jumps once it is there.
      loadAtLeast(photosBefore(scrubberIndex(buckets), day) + 60);
      setScrollTarget(day);
    },
    [buckets, loadAtLeast]
  );
  const clearScrollTarget = useCallback(() => setScrollTarget(null), []);
  const oldestDay = buckets.length > 0 ? buckets[buckets.length - 1].bucket_day : null;
  const onTopDayChange = useCallback((day: string) => setTopDay(day === UNDATED_DAY ? oldestDay : day), [oldestDay]);
  const selection = useGridSelection(undefined, undefined, undefined, items);
  const [refreshing, setRefreshing] = useState(false);
  const topInset = useTopBarInset();

  const onRefresh = useCallback(async () => {
    if (userId == null) return;
    setRefreshing(true);
    try {
      await runSync(db, { userId, reason: "refresh" });
    } finally {
      setRefreshing(false);
    }
  }, [db, userId]);

  const openPhoto = useCallback(
    (item: GridItem) => {
      if (selection.active) {
        selection.toggle(item);
        return;
      }
      // Never a dead tap: a camera-roll asset has no image hash until it is
      // hashed, and the old `if (item.imageHash)` guard silently swallowed the
      // press so the viewer looked unimplemented. The viewer resolves a remote
      // id, an image hash, or a local asset id — and the tile it already has
      // rides along so the viewer can paint before it queries anything.
      router.push(photoRoute(item));
    },
    [router, selection]
  );

  return (
    <View testID="timeline-screen" style={{ flex: 1, backgroundColor: theme.background }}>
      {items.length === 0 && loading ? (
        <View testID="timeline-loading" style={{ flex: 1 }} />
      ) : items.length === 0 ? (
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 32, paddingTop: topInset }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.brand} />}
        >
          <Text testID="timeline-empty" style={{ color: theme.muted, textAlign: "center" }}>
            {filtered ? t("timelineFilter.empty") : t("timeline.empty")}
          </Text>
          {filtered ? (
            <Pressable testID="timeline-filter-clear" onPress={() => setFilterOpen(true)} style={{ marginTop: 12 }}>
              <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("timelineFilter.title")}</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : (
        <GestureDetector gesture={pinch}>
          <View testID="timeline-pinch" style={{ flex: 1 }} collapsable={false}>
            <TimelineList
              items={items}
              serverAddress={base}
              accessToken={token}
              onPressItem={openPhoto}
              onLongPressItem={selection.enter}
              onToggleDay={(dayItems) => selection.toggleGroup(dayItems)}
              selectionActive={selection.active}
              isSelected={selection.isSelected}
              onEndReached={loadMore}
              topInset={topInset}
              columns={density.columns}
              groupBy={density.groupBy}
              scrollTarget={scrollTarget}
              onScrolledToTarget={clearScrollTarget}
              onTopDayChange={onTopDayChange}
              onScrollActivity={onScrollActivity}
              ListHeaderComponent={selection.active || !showMemories ? undefined : <MemoriesCard />}
            />
          </View>
        </GestureDetector>
      )}
      {items.length > 0 ? (
        <TimelineScrubber
          buckets={buckets}
          currentDay={topDay}
          visible={scrolling}
          topInset={topInset}
          onScrubEnd={scrubTo}
        />
      ) : null}
      {selection.active ? null : (
        <FloatingTopBar
          left={
            total > 0 ? (
              <Text testID="timeline-count" style={{ color: theme.muted, fontSize: 14, paddingLeft: 4 }}>
                {t("timeline.countDays", { photos: t("timeline.count", { count: total }), days: t("timeline.days", { count: dayCount }) })}
              </Text>
            ) : null
          }
        >
          <TopBarButton
            testID="timeline-filter-button"
            icon="filter"
            label={t("timelineFilter.open")}
            active={filtered}
            onPress={() => setFilterOpen(true)}
          />
        </FloatingTopBar>
      )}
      <TimelineFilterSheet
        visible={filterOpen}
        filter={filter}
        savedDefault={savedDefault}
        onChange={setFilter}
        onClose={() => setFilterOpen(false)}
      />
      {selection.overlay}
      <RewindAutoOpen enabled={!selection.active && !filterOpen} />
    </View>
  );
}
