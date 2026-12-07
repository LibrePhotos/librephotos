import { useCallback, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Photoset, useDateAlbumPhotoChunksQuery } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OnlinePhotoGrid } from "@/components/OnlinePhotoGrid";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { goBackOr } from "@/lib/navigation";
import { pigPhotoToItem } from "@/lib/pigPhoto";
import { userDisplayName } from "@/lib/sharing";
import { useTheme } from "@/theme";
import { useLibraryShares } from "./libraryShareQueries";
import { useLeaveLibrary } from "./LibrarySharingScreen";

export function SharedLibraryScreen({ ownerId }: { ownerId: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const { query, received } = useLibraryShares(isOnline);
  const share = received.find((row) => row.owner.id === ownerId);
  const photos = useDateAlbumPhotoChunksQuery(Photoset.NONE, { library: ownerId }, { enabled: isOnline && share !== undefined });
  const confirmLeave = useLeaveLibrary();

  const items = useMemo(() => photos.data?.pages.flatMap((page) => page.photos.map(pigPhotoToItem)) ?? [], [photos.data]);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = photos;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const name = share ? userDisplayName(share.owner) : "";
  const notShared = isOnline && query.isSuccess && share === undefined;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={share ? t("librarySharing.libraryOf", { name }) : t("librarySharing.title")}
        fallback="/sharing/library"
        right={
          share ? (
            <Pressable
              testID="shared-library-leave"
              accessibilityRole="button"
              accessibilityLabel={t("librarySharing.leave")}
              onPress={() => confirmLeave(share, () => goBackOr(router, "/sharing/library"))}
              hitSlop={8}
              style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="leave" size={22} color={theme.text} />
            </Pressable>
          ) : null
        }
      />
      {share ? (
        <Text style={{ color: theme.muted, paddingHorizontal: 16, marginTop: -4, marginBottom: 8, fontSize: 12 }}>
          {t("librarySharing.readOnly")}
        </Text>
      ) : null}
      {notShared ? (
        <View testID="shared-library-gone" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <Text style={{ color: theme.muted, textAlign: "center" }}>{t("librarySharing.notShared")}</Text>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <OnlinePhotoGrid
            testID="shared-library-grid"
            items={items}
            isLoading={query.isLoading || photos.isLoading}
            isError={query.isError || photos.isError}
            emptyMessage={t("librarySharing.emptyLibrary", { name })}
            onEndReached={loadMore}
          />
        </View>
      )}
    </SafeAreaView>
  );
}
