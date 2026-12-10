import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import {
  endpoints,
  mediaHeaders,
  squareThumbnailUrl,
  stackKeys,
  useApiClient,
  type StackPhoto,
} from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { goBackOr } from "@/lib/navigation";
import { formatBytes } from "@/lib/format";
import { useTheme } from "@/theme";
import { useStackActions } from "./useStackActions";

const COLUMNS = 3;
const GAP = 4;
const SHEET_SWAP_MS = 300;

export function StackScreen({ stackId }: { stackId: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const base = serverAddress();
  const { width } = useWindowDimensions();
  const [picked, setPicked] = useState<StackPhoto | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const query = useQuery({
    queryKey: stackKeys.detail(stackId),
    queryFn: () => endpoints.fetchStack(client, stackId),
    enabled: isOnline,
  });
  const stack = query.data;
  const hashes = useMemo(() => (stack?.photos ?? []).map((photo) => photo.image_hash), [stack]);
  const leave = () => goBackOr(router, "/albums/stacks");
  const actions = useStackActions((_target, stackDeleted) => {
    if (stackDeleted) leave();
  });

  const tile = Math.floor((width - GAP * (COLUMNS + 1)) / COLUMNS);
  const title = stack ? t(`stacks.type.${stack.stack_type}`) : t("stacks.title");
  const offline = isOnline ? undefined : t("offline.needsConnection");

  const photoOptions: SheetOption[] = picked
    ? [
        {
          key: "open",
          testID: "stack-photo-open",
          icon: "photo",
          label: t("stacks.openPhoto"),
          onPress: () => {
            setPicked(null);
            router.push(`/photo/${picked.image_hash}`);
          },
        },
        {
          key: "cover",
          testID: "stack-photo-cover",
          icon: "star",
          label: t("stacks.makeCover"),
          disabled: !isOnline || picked.is_primary === true || actions.busy,
          hint: picked.is_primary === true ? t("stacks.isCover") : offline,
          onPress: () => {
            setPicked(null);
            actions.setPrimary.mutate({ stackId, imageHash: picked.image_hash, stackHashes: hashes });
          },
        },
        {
          key: "remove",
          testID: "stack-photo-remove",
          icon: "leave",
          label: t("stacks.removeFromStack"),
          disabled: !isOnline || actions.busy,
          hint: offline,
          onPress: () => {
            setPicked(null);
            actions.remove.mutate({ stackId, imageHash: picked.image_hash, stackHashes: hashes });
          },
        },
      ]
    : [];

  const askUnstack = () =>
    Alert.alert(t("stacks.unstackTitle"), t("stacks.unstackMessage"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("stacks.unstack"),
        style: "destructive",
        onPress: () => actions.unstack.mutate({ stackId, stackHashes: hashes }, { onSuccess: leave }),
      },
    ]);
  const confirmUnstack = () => {
    setMenuOpen(false);
    setTimeout(askUnstack, SHEET_SWAP_MS);
  };

  return (
    <SafeAreaView testID="stack-screen" style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={title}
        fallback="/albums/stacks"
        testID="stack-title"
        right={
          <Pressable
            testID="stack-menu-button"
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
        <View testID="stack-offline" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <Text style={{ color: theme.muted, textAlign: "center" }}>{t("stacks.offline")}</Text>
        </View>
      ) : !stack ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          {query.isError ? (
            <Text testID="stack-error" style={{ color: theme.muted }}>{t("stacks.loadFailed")}</Text>
          ) : (
            <ActivityIndicator color={theme.brand} />
          )}
        </View>
      ) : (
        <FlatList
          testID="stack-photos"
          data={stack.photos}
          numColumns={COLUMNS}
          keyExtractor={(photo) => photo.id}
          ListHeaderComponent={
            <Text style={{ color: theme.muted, fontSize: 13, paddingHorizontal: 12, paddingBottom: 8 }}>
              {t("stacks.hint", { count: stack.photo_count })}
            </Text>
          }
          contentContainerStyle={{ padding: GAP, gap: GAP }}
          columnWrapperStyle={{ gap: GAP }}
          renderItem={({ item }) => (
            <Pressable
              testID={`stack-photo-${item.image_hash}`}
              accessibilityRole="button"
              accessibilityLabel={item.is_primary === true ? t("stacks.coverPhoto") : t("stacks.photoActions")}
              onPress={() => setPicked(item)}
              style={{ width: tile }}
            >
              <Image
                source={{ uri: squareThumbnailUrl(base, item.image_hash), headers }}
                style={{
                  width: tile,
                  height: tile,
                  borderRadius: 6,
                  borderWidth: item.is_primary === true ? 3 : 0,
                  borderColor: theme.brand,
                  backgroundColor: theme.border,
                }}
                contentFit="cover"
                cachePolicy="disk"
              />
              {item.is_primary === true ? (
                <View style={{ position: "absolute", top: 6, left: 6, backgroundColor: theme.brand, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 }}>
                  <Text style={{ color: "#fff", fontSize: 10, fontWeight: "700" }}>{t("stacks.cover")}</Text>
                </View>
              ) : null}
              <Text style={{ color: theme.muted, fontSize: 11, paddingTop: 2 }}>
                {[item.width && item.height ? `${item.width} × ${item.height}` : null, formatBytes(item.size)].filter(Boolean).join(" · ")}
              </Text>
            </Pressable>
          )}
        />
      )}

      <OptionSheet
        visible={picked !== null}
        title={t("stacks.photoActions")}
        testID="stack-photo-sheet"
        options={photoOptions}
        onClose={() => setPicked(null)}
      />
      <OptionSheet
        visible={menuOpen}
        title={title}
        testID="stack-menu"
        onClose={() => setMenuOpen(false)}
        options={[
          {
            key: "unstack",
            testID: "stack-unstack",
            icon: "deleteForever",
            label: t("stacks.unstack"),
            destructive: true,
            disabled: !isOnline || !stack || actions.busy,
            hint: offline,
            onPress: confirmUnstack,
          },
        ]}
      />
    </SafeAreaView>
  );
}
