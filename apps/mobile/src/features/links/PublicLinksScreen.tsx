import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  albumKeys,
  endpoints,
  mediaHeaders,
  photoKeys,
  squareThumbnailUrl,
  useApiClient,
  useUserAlbumsQuery,
  type UserAlbumInfo,
} from "@librephotos/api-client";
import { CARD_RADIUS } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { OptionSheet } from "@/components/OptionSheet";
import { ScreenHeader } from "@/components/ScreenHeader";
import { AlbumShareSheet } from "@/features/albums/AlbumShareSheet";
import { photoRoute } from "@/features/viewer/route";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { publicAlbumUrl, stillThumbnailUrl } from "@/lib/sharing";
import { useToastStore } from "@/stores/toasts";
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
  return <Text style={{ color: theme.muted, fontWeight: "600", fontSize: 13, paddingTop: 20, paddingBottom: 8 }}>{children}</Text>;
}

function EmptyLine({ children, testID }: { children: string; testID: string }) {
  const theme = useTheme();
  return (
    <Text testID={testID} style={{ color: theme.muted, paddingVertical: 4 }}>
      {children}
    </Text>
  );
}

function useAlbumLinkActions(album: UserAlbumInfo | null, onDone: () => void) {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const stop = useMutation({
    mutationFn: (albumId: number) => endpoints.setUserAlbumPublic(client, { albumId, isPublic: false }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: albumKeys.userAlbums() });
      void queryClient.invalidateQueries({ queryKey: albumKeys.sharedByMe() });
    },
    onError: () => pushToast({ level: "error", message: t("sharing.shareError") }),
  });
  const url = album?.public_slug ? publicAlbumUrl(serverAddress(), album.public_slug) : null;
  return {
    url,
    copy: () => {
      onDone();
      if (url) void Clipboard.setStringAsync(url).then(() => pushToast({ level: "info", message: t("sharing.linkCopied") }));
    },
    share: () => {
      onDone();
      if (url) void Share.share({ message: url, url }).catch(() => pushToast({ level: "error", message: t("sharing.shareLinkFailed") }));
    },
    stopSharing: () => {
      onDone();
      if (!album) return;
      Alert.alert(t("albumShare.turnOffTitle"), t("albumShare.turnOffMessage"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("albumShare.turnOffConfirm"), style: "destructive", onPress: () => stop.mutate(album.id) },
      ]);
    },
  };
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
  const [menuFor, setMenuFor] = useState<UserAlbumInfo | null>(null);
  const actions = useAlbumLinkActions(menuFor, () => setMenuFor(null));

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
            <EmptyLine testID="public-albums-empty">{t("photoLinks.noPublicAlbums")}</EmptyLine>
          ) : (
            <View style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, overflow: "hidden" }}>
            {publicAlbums.map((album, index) => (
              <Pressable
                key={album.id}
                testID={`public-album-${album.id}`}
                accessibilityRole="button"
                onPress={() => setSharing(album)}
                android_ripple={{ color: theme.border }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingLeft: 12,
                  paddingVertical: 10,
                  borderBottomColor: theme.border,
                  borderBottomWidth: index === publicAlbums.length - 1 ? 0 : 1,
                }}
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
                <Pressable
                  testID={`public-album-${album.id}-more`}
                  accessibilityRole="button"
                  accessibilityLabel={t("collections.more")}
                  onPress={() => setMenuFor(album)}
                  style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="moreVertical" size={20} color={theme.muted} />
                </Pressable>
              </Pressable>
            ))}
            </View>
          )}

          <SectionTitle>{links.isError ? t("photoLinks.title") : `${t("photoLinks.title")} · ${photoLinks.length}`}</SectionTitle>
          {links.isError ? (
            <EmptyLine testID="photo-links-error">{t("common.error")}</EmptyLine>
          ) : photoLinks.length === 0 ? (
            <EmptyLine testID="photo-links-empty">{t("photoLinks.noneHint")}</EmptyLine>
          ) : (
            <View style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, paddingHorizontal: 12 }}>
            {photoLinks.map((link, index) => (
              <View
                key={link.photo_id}
                testID={`photo-link-row-${link.photo_id}`}
                style={{ flexDirection: "row", gap: 12, paddingVertical: 12, borderBottomColor: theme.border, borderBottomWidth: index === photoLinks.length - 1 ? 0 : 1 }}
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
            ))}
            </View>
          )}
        </ScrollView>
      )}
      <OptionSheet
        visible={menuFor != null}
        title={menuFor?.title ?? ""}
        testID="public-album-menu"
        onClose={() => setMenuFor(null)}
        options={[
          { key: "copy", icon: "copy", label: t("sharing.copyLink"), disabled: actions.url == null, onPress: actions.copy },
          { key: "share", icon: "share", label: t("sharing.shareLink"), disabled: actions.url == null, onPress: actions.share },
          {
            key: "settings",
            icon: "settings",
            label: t("photoLinks.linkSettings"),
            onPress: () => {
              const album = menuFor;
              setMenuFor(null);
              setSharing(album);
            },
          },
          { key: "stop", icon: "trash", label: t("sharing.stopSharing"), destructive: true, onPress: actions.stopSharing },
        ]}
      />
      {sharing ? (
        <AlbumShareSheet albumId={sharing.id} title={sharing.title} visible onClose={() => setSharing(null)} />
      ) : null}
    </SafeAreaView>
  );
}
