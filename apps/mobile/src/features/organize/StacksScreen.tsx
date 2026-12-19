import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import {
  endpoints,
  mediaHeaders,
  squareThumbnailUrl,
  stackKeys,
  useApiClient,
  type PhotoStackListItem,
} from "@librephotos/api-client";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { OptionSheet } from "@/components/OptionSheet";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { formatFullDate } from "@/lib/format";
import { useTheme, type ThemeColors } from "@/theme";
import { useStackActions } from "./useStackActions";

const PAGE_SIZE = 30;
const PREVIEWS = 4;

export function StacksScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const base = serverAddress();
  const [menuOpen, setMenuOpen] = useState(false);
  const actions = useStackActions();

  const query = useInfiniteQuery({
    queryKey: stackKeys.list({ pageSize: PAGE_SIZE }),
    queryFn: ({ pageParam }) => endpoints.fetchStacks(client, { page: pageParam, pageSize: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    enabled: isOnline,
  });
  const stacks = useMemo(() => (query.data?.pages ?? []).flatMap((page) => page.results), [query.data]);

  return (
    <SafeAreaView testID="stacks-screen" style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={t("stacks.title")}
        fallback="/(tabs)/albums"
        testID="stacks-title"
        right={
          <Pressable
            testID="stacks-menu-button"
            accessibilityRole="button"
            accessibilityLabel={t("stacks.menu")}
            onPress={() => setMenuOpen(true)}
            hitSlop={8}
            style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="more" size={22} color={theme.text} />
          </Pressable>
        }
      />

      {!isOnline ? (
        <Message testID="stacks-offline" text={t("stacks.offline")} theme={theme} />
      ) : query.isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={theme.brand} />
        </View>
      ) : query.isError ? (
        <Message testID="stacks-error" text={t("stacks.loadFailed")} theme={theme} />
      ) : stacks.length === 0 ? (
        <EmptyState
          testID="stacks-empty"
          icon="stack"
          title={t("stacks.empty")}
          actionLabel={t("stacks.detect")}
          onAction={actions.detect.isPending ? undefined : () => actions.detect.mutate()}
        />
      ) : (
        <FlatList
          testID="stacks-list"
          data={stacks}
          keyExtractor={(stack) => stack.id}
          contentContainerStyle={{ padding: 16, gap: 12 }}
          refreshing={query.isRefetching && !query.isFetchingNextPage}
          onRefresh={() => void query.refetch()}
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
          }}
          renderItem={({ item }) => (
            <StackRow
              stack={item}
              serverAddress={base}
              headers={headers}
              theme={theme}
              onPress={() => router.push({ pathname: "/albums/stacks/[id]", params: { id: item.id } })}
            />
          )}
        />
      )}

      <OptionSheet
        visible={menuOpen}
        title={t("stacks.title")}
        testID="stacks-menu"
        onClose={() => setMenuOpen(false)}
        options={[
          {
            key: "detect",
            testID: "stacks-detect",
            icon: "search",
            label: t("stacks.detect"),
            disabled: !isOnline || actions.detect.isPending,
            hint: isOnline ? undefined : t("offline.needsConnection"),
            onPress: () => {
              setMenuOpen(false);
              actions.detect.mutate();
            },
          },
        ]}
      />
    </SafeAreaView>
  );
}

function StackRow({
  stack,
  serverAddress,
  headers,
  theme,
  onPress,
}: {
  stack: PhotoStackListItem;
  serverAddress: string;
  headers: Record<string, string>;
  theme: ThemeColors;
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const previews = stack.preview_photos.slice(0, PREVIEWS);
  const date = formatFullDate(stack.sequence_start ?? stack.created_at, { locale: i18n.language, withTime: false });
  return (
    <Pressable
      testID={`stack-row-${stack.id}`}
      accessibilityRole="button"
      onPress={onPress}
      style={{ backgroundColor: theme.card, borderRadius: 14, padding: 12, gap: 10 }}
    >
      <View style={{ flexDirection: "row", gap: 6 }}>
        {previews.map((photo) => (
          <Image
            key={photo.image_hash}
            source={{ uri: squareThumbnailUrl(serverAddress, photo.image_hash), headers }}
            style={{ flex: 1, aspectRatio: 1, borderRadius: 8, backgroundColor: theme.border }}
            contentFit="cover"
            cachePolicy="disk"
          />
        ))}
        {Array.from({ length: PREVIEWS - previews.length }, (_, index) => (
          <View key={`empty-${index}`} style={{ flex: 1 }} />
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontWeight: "700" }}>{t(`stacks.type.${stack.stack_type}`)}</Text>
          <Text style={{ color: theme.muted, fontSize: 13 }}>
            {[t("stacks.photoCount", { count: stack.photo_count }), date].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Icon name="viewAll" size={18} color={theme.muted} />
      </View>
    </Pressable>
  );
}

function Message({ text, testID, theme }: { text: string; testID: string; theme: ThemeColors }) {
  return (
    <View testID={testID} style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
      <Text style={{ color: theme.muted, textAlign: "center" }}>{text}</Text>
    </View>
  );
}
