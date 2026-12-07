import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { duplicateKeys, endpoints, mediaHeaders, useApiClient, type ReviewStatus } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OptionSheet } from "@/components/OptionSheet";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { useTheme } from "@/theme";
import { DuplicateCard } from "./DuplicateCard";
import { useDuplicateActions, type DuplicateOutcome } from "./useDuplicateActions";

const PAGE_SIZE = 20;
export const SETTLE_MS = 800;
const TABS: readonly ReviewStatus[] = ["pending", "resolved", "dismissed"];

export function DuplicatesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const base = serverAddress();
  const { width } = useWindowDimensions();
  const listRef = useRef<FlatList<string>>(null);

  const [tab, setTab] = useState<ReviewStatus>("pending");
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [index, setIndex] = useState(0);
  const [outcome, setOutcome] = useState<DuplicateOutcome | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const query = useInfiniteQuery({
    queryKey: duplicateKeys.list(undefined, tab, undefined, PAGE_SIZE),
    queryFn: ({ pageParam }) => endpoints.fetchDuplicates(client, { status: tab, page: pageParam, pageSize: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    enabled: isOnline,
  });

  const fetched = useMemo(
    () => [...new Set((query.data?.pages ?? []).flatMap((page) => page.results.map((group) => group.id)))],
    [query.data]
  );
  const ids = useMemo(() => fetched.filter((id) => !done.has(id)), [fetched, done]);
  const total = Math.max(0, (query.data?.pages[0]?.count ?? 0) - (fetched.length - ids.length));

  const [settling, setSettling] = useState(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settle = useCallback(() => {
    setSettling(true);
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => setSettling(false), SETTLE_MS);
  }, []);
  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    []
  );

  const onDone = useCallback(
    (next: DuplicateOutcome) => {
      settle();
      setOutcome(next);
      setDone((current) => {
        const updated = new Set(current);
        if (next.kind === "reverted" && tab === "pending") updated.delete(next.id);
        else updated.add(next.id);
        return updated;
      });
    },
    [tab, settle]
  );
  const actions = useDuplicateActions(onDone);

  const switchTab = (next: ReviewStatus) => {
    setTab(next);
    setDone(new Set());
    setOutcome(null);
    setIndex(0);
  };

  const skip = () => {
    const next = index + 1;
    if (next >= ids.length) return;
    settle();
    setIndex(next);
    listRef.current?.scrollToIndex({ index: next, animated: true });
  };

  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    if (next !== index) settle();
    setIndex(next);
  };

  const openPhoto = useCallback((imageHash: string) => router.push(`/photo/${imageHash}`), [router]);

  return (
    <SafeAreaView testID="duplicates-screen" style={{ flex: 1, backgroundColor: theme.background }} edges={["top", "bottom"]}>
      <ScreenHeader
        title={t("duplicates.title")}
        fallback="/(tabs)/albums"
        testID="duplicates-title"
        right={
          <Pressable
            testID="duplicates-menu-button"
            accessibilityRole="button"
            accessibilityLabel={t("duplicates.menu")}
            onPress={() => setMenuOpen(true)}
            hitSlop={8}
            style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="more" size={22} color={theme.text} />
          </Pressable>
        }
      />

      <View style={{ flexDirection: "row", backgroundColor: theme.card, borderRadius: 10, padding: 4, marginHorizontal: 16, marginBottom: 8 }}>
        {TABS.map((key) => (
          <Pressable
            key={key}
            testID={`duplicates-tab-${key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            onPress={() => switchTab(key)}
            style={{ flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: tab === key ? theme.background : "transparent", alignItems: "center" }}
          >
            <Text style={{ color: tab === key ? theme.text : theme.muted, fontWeight: "600" }}>{t(`duplicates.tab.${key}`)}</Text>
          </Pressable>
        ))}
      </View>

      {!isOnline ? (
        <Centered testID="duplicates-offline" text={t("duplicates.offline")} />
      ) : query.isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={theme.brand} />
        </View>
      ) : query.isError ? (
        <Centered testID="duplicates-error" text={t("duplicates.loadFailed")} />
      ) : ids.length === 0 ? (
        <View testID="duplicates-empty" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 16 }}>
          <Text style={{ color: theme.muted, textAlign: "center" }}>{t(`duplicates.empty.${tab}`)}</Text>
          {tab === "pending" ? (
            <Pressable
              testID="duplicates-detect-empty"
              accessibilityRole="button"
              onPress={() => actions.detect.mutate()}
              disabled={actions.detect.isPending}
              style={{ backgroundColor: theme.brand, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 }}
            >
              <Text style={{ color: "#fff", fontWeight: "700" }}>{t("duplicates.detect")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <>
          <Text testID="duplicates-progress" style={{ color: theme.muted, fontSize: 13, paddingHorizontal: 16, paddingBottom: 4 }}>
            {t("duplicates.progress", { index: Math.min(index + 1, ids.length), count: total })}
          </Text>
          <FlatList
            ref={listRef}
            testID="duplicates-cards"
            data={ids}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(id) => id}
            getItemLayout={(_data, itemIndex) => ({ length: width, offset: width * itemIndex, index: itemIndex })}
            onMomentumScrollEnd={onScrollEnd}
            onEndReached={() => {
              if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
            }}
            renderItem={({ item }) => (
              <DuplicateCard
                groupId={item}
                width={width}
                serverAddress={base}
                headers={headers}
                busy={actions.busy || settling}
                onResolve={(request) => actions.resolve.mutate(request)}
                onDismiss={(id) => actions.dismiss.mutate(id)}
                onRevert={(id) => actions.revert.mutate(id)}
                onSkip={skip}
                onOpenPhoto={openPhoto}
              />
            )}
          />
        </>
      )}

      {outcome ? (
        <View testID="duplicates-outcome" style={{ flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 10, backgroundColor: theme.card }}>
          <Text style={{ color: theme.text, flex: 1 }}>{outcomeText(outcome, t)}</Text>
          {outcome.kind === "resolved" ? (
            <Pressable testID="duplicates-undo" accessibilityRole="button" onPress={() => actions.revert.mutate(outcome.id)} disabled={actions.busy} hitSlop={8}>
              <Text style={{ color: theme.brand, fontWeight: "700" }}>{t("duplicates.undo")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <OptionSheet
        visible={menuOpen}
        title={t("duplicates.title")}
        testID="duplicates-menu"
        onClose={() => setMenuOpen(false)}
        options={[
          {
            key: "detect",
            testID: "duplicates-detect",
            icon: "search",
            label: t("duplicates.detect"),
            disabled: !isOnline || actions.detect.isPending,
            hint: isOnline ? undefined : t("offline.needsConnection"),
            onPress: () => {
              setMenuOpen(false);
              actions.detect.mutate();
            },
          },
          {
            key: "refresh",
            testID: "duplicates-refresh",
            icon: "refresh",
            label: t("duplicates.refresh"),
            disabled: !isOnline,
            hint: isOnline ? undefined : t("offline.needsConnection"),
            onPress: () => {
              setMenuOpen(false);
              setDone(new Set());
              setOutcome(null);
              void query.refetch();
            },
          },
        ]}
      />
    </SafeAreaView>
  );
}

function outcomeText(outcome: DuplicateOutcome, t: (key: string, options?: Record<string, number>) => string): string {
  if (outcome.kind === "resolved") return t("duplicates.resolved", { count: outcome.trashed });
  if (outcome.kind === "dismissed") return t("duplicates.dismissed");
  return t("duplicates.reverted", { count: outcome.restored });
}

function Centered({ text, testID }: { text: string; testID: string }) {
  const theme = useTheme();
  return (
    <View testID={testID} style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
      <Text style={{ color: theme.muted, textAlign: "center" }}>{text}</Text>
    </View>
  );
}
