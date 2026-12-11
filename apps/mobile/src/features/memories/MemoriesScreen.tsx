import { useCallback, useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { mediaHeaders, type Memory } from "@librephotos/api-client";
import { MirrorGrid, type GridItem } from "@/components/MirrorGrid";
import { useReactiveQuery } from "@/db/provider";
import { onThisDay } from "@librephotos/local-db";
import { tileRowToItem } from "@/features/photos/FilterScreen";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/theme";
import { photoRoute } from "@/features/viewer/route";
import { MemoryCard } from "./MemoryCard";
import { memoryStoryRoute } from "./MemoriesCard";
import { useServerMemories } from "./useServerMemories";

const GUTTER = 16;
const GAP = 12;

function ServerMemoriesGrid({ memories }: { memories: readonly Memory[] }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - GUTTER * 2 - GAP) / 2);

  if (memories.length === 0) {
    return (
      <View testID="memories-empty" style={{ padding: 32, alignItems: "center", gap: 8 }}>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("memories.emptyTitle")}</Text>
        <Text style={{ color: theme.muted, textAlign: "center" }}>{t("memories.emptyDescription")}</Text>
      </View>
    );
  }

  return (
    <ScrollView testID="memories-server-grid" contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 32, gap: GAP }}>
      <Pressable
        testID="memories-play-all"
        accessibilityRole="button"
        onPress={() => router.push(memoryStoryRoute("all"))}
        style={{
          alignSelf: "flex-start",
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          backgroundColor: theme.brand,
          borderRadius: 18,
          paddingHorizontal: 14,
          paddingVertical: 8,
        }}
      >
        <Icon name="play" size={16} color="#ffffff" />
        <Text style={{ color: "#ffffff", fontWeight: "700" }}>{t("memories.playAll")}</Text>
      </Pressable>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
        {memories.map((memory) => (
          <MemoryCard
            key={memory.id}
            memory={memory}
            width={cardWidth}
            base={base}
            headers={headers}
            onPress={() => router.push(memoryStoryRoute(memory.id))}
          />
        ))}
      </View>
    </ScrollView>
  );
}

function LocalMemoriesGrid() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();
  const { data: items, loading } = useReactiveQuery(
    ["on-this-day-items", 500],
    async (db) => (await onThisDay(db, { limit: 500 })).map(tileRowToItem),
    [] as GridItem[],
    { tables: ["remote_photo"] }
  );

  const openPhoto = useCallback(
    (item: GridItem) => {
      router.push(photoRoute(item));
    },
    [router]
  );

  return (
    <MirrorGrid
      testID="memories-grid"
      items={items}
      serverAddress={base}
      accessToken={token}
      onPressItem={openPhoto}
      ListEmptyComponent={
        loading ? null : (
          <View testID="memories-empty" style={{ padding: 32, alignItems: "center" }}>
            <Text style={{ color: theme.muted }}>{t("memories.empty")}</Text>
          </View>
        )
      }
    />
  );
}

export function MemoriesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const memories = useServerMemories();
  const total = memories.source === "server" ? memories.memories.reduce((sum, memory) => sum + memory.numberOfItems, 0) : 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={t("memories.title")}
        subtitle={total > 0 ? t("library.count", { count: total }) : null}
        fallback="/photos"
        testID="memories"
      />
      <View style={{ flex: 1 }}>
        {memories.source === "server" ? <ServerMemoriesGrid memories={memories.memories} /> : null}
        {memories.source === "local" ? <LocalMemoriesGrid /> : null}
        {memories.source === "pending" ? (
          <ActivityIndicator testID="memories-loading" style={{ marginTop: 32 }} color={theme.brand} />
        ) : null}
      </View>
    </SafeAreaView>
  );
}
