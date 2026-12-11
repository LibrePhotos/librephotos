import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  endpoints,
  mediaHeaders,
  photoKeys,
  squareThumbnailUrl,
  useApiClient,
  useUserAlbumsQuery,
  type UserAlbumInfo,
} from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { ScreenHeader } from "@/components/ScreenHeader";
import { AlbumShareSheet } from "@/features/albums/AlbumShareSheet";
import { photoRoute } from "@/features/viewer/route";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { stillThumbnailUrl } from "@/lib/sharing";
import { useTheme } from "@/theme";
import { PhotoLinkControls } from "./PhotoLinkControls";

const THUMB = 56;

export function usePhotoShareLinksQuery(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoKeys.shares(),
    queryFn: () => endpoints.fetchPhotoShareLinks(client),
    enabled,
  });
}

function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={{ color: theme.muted, fontWeight: "600", fontSize: 13, paddingVertical: 6 }}>{children}</Text>;
}

export function PublicLinksScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const base = serverAddress();
  const albums = useUserAlbumsQuery();
  const links = usePhotoShareLinksQuery(isOnline);
  const [sharing, setSharing] = useState<UserAlbumInfo | null>(null);

  const publicAlbums = (albums.data ?? []).filter((album) => album.public);
  const photoLinks = links.data ?? [];
  const loading = albums.isLoading || links.isLoading;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("sharing.links")} fallback="/sharing" />
      {!isOnline ? (
        <View testID="public-links-offline" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <Text style={{ color: theme.text, fontWeight: "600", marginBottom: 6 }}>{t("common.offline")}</Text>
          <Text style={{ color: theme.muted, textAlign: "center" }}>{t("common.offlineHint")}</Text>
        </View>
      ) : loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={theme.brand} />
        </View>
      ) : (
        <ScrollView testID="public-links" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}>
          <SectionTitle>{`${t("sharing.albums")} · ${publicAlbums.length}`}</SectionTitle>
          {publicAlbums.length === 0 ? (
            <Text testID="public-albums-empty" style={{ color: theme.muted, paddingVertical: 8 }}>
              {t("photoLinks.noPublicAlbums")}
            </Text>
          ) : (
            publicAlbums.map((album) => (
              <Pressable
                key={album.id}
                testID={`public-album-${album.id}`}
                accessibilityRole="button"
                onPress={() => setSharing(album)}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomColor: theme.border, borderBottomWidth: 1 }}
              >
                <Image
                  style={{ width: THUMB, height: THUMB, borderRadius: 8, backgroundColor: theme.card }}
                  source={album.cover_photo ? { uri: squareThumbnailUrl(base, album.cover_photo.image_hash), headers } : undefined}
                  contentFit="cover"
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text }} numberOfLines={1}>
                    {album.title}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 12 }}>{t("photoLinks.albumPhotos", { count: album.photo_count })}</Text>
                </View>
                <Icon name="viewAll" size={18} color={theme.muted} />
              </Pressable>
            ))
          )}

          <SectionTitle>{links.isError ? t("photoLinks.title") : `${t("photoLinks.title")} · ${photoLinks.length}`}</SectionTitle>
          {links.isError ? (
            <Text testID="photo-links-error" style={{ color: theme.muted, paddingVertical: 8 }}>
              {t("common.error")}
            </Text>
          ) : photoLinks.length === 0 ? (
            <View testID="photo-links-empty" style={{ paddingVertical: 8 }}>
              <Text style={{ color: theme.text }}>{t("photoLinks.none")}</Text>
              <Text style={{ color: theme.muted, fontSize: 13 }}>{t("photoLinks.noneHint")}</Text>
            </View>
          ) : (
            photoLinks.map((link) => (
              <View
                key={link.photo_id}
                testID={`photo-link-row-${link.photo_id}`}
                style={{ flexDirection: "row", gap: 12, paddingVertical: 12, borderBottomColor: theme.border, borderBottomWidth: 1 }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("photoLinks.openPhoto")}
                  onPress={() => router.push(photoRoute({ key: link.photo_id, photoId: link.photo_id, imageHash: link.image_hash }))}
                >
                  <Image
                    testID={`photo-link-thumb-${link.photo_id}`}
                    style={{ width: THUMB, height: THUMB, borderRadius: 8, backgroundColor: theme.card }}
                    source={{ uri: stillThumbnailUrl(base, link.image_hash, link.video), headers }}
                    contentFit="cover"
                  />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <PhotoLinkControls
                    testID={`photo-link-${link.photo_id}`}
                    photoId={link.photo_id}
                    url={link.url}
                    expiresAt={link.expires_at}
                  />
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}
      {sharing ? (
        <AlbumShareSheet albumId={sharing.id} title={sharing.title} visible onClose={() => setSharing(null)} />
      ) : null}
    </SafeAreaView>
  );
}
