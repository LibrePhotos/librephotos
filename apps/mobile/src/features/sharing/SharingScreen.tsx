import { useMemo, useState, type ReactNode } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import {
  useSharedAlbumsByMeQuery,
  useSharedAlbumsWithMeQuery,
  useSharedPhotosByMeQuery,
  useSharedPhotosWithMeQuery,
  useUserAlbumsQuery,
  mediaHeaders,
  squareThumbnailUrl,
  type SimpleUser,
  type UserAlbumInfo,
} from "@librephotos/api-client";
import type { GridItem } from "@/components/MirrorGrid";
import { Icon, type IconName } from "@/components/Icon";
import { OnlinePhotoGrid } from "@/components/OnlinePhotoGrid";
import { OptionSheet } from "@/components/OptionSheet";
import { pigPhotoToItem } from "@/lib/pigPhoto";
import { userDisplayName } from "@/lib/sharing";
import { ScreenHeader } from "@/components/ScreenHeader";
import { CARD_RADIUS } from "@/components/Card";
import { SharedWithMeSections, useSharedGroupsQuery, useSharedPeopleQuery } from "@/features/sharedWithMe/SharedWithMeSections";
import { useLibraryShares } from "@/features/libraryShare/libraryShareQueries";
import { useNameShares } from "@/features/nameShare/nameShareQueries";
import { usePhotoShareLinksQuery } from "@/features/links/PublicLinksScreen";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { useGridSelection, type GridExtraAction } from "@/features/selection/useGridSelection";
import { useTheme } from "@/theme";
import { recipientsOf, usePhotoSharingMutation } from "./unsharePhotos";

type Tab = "byMe" | "withMe";

const COVER = 56;

type PendingUnshare = { imageHashes: string[]; recipients: SimpleUser[]; done: () => void };

function uniqueItems(items: GridItem[]): GridItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
}

function GroupCard({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={{ marginHorizontal: 16, backgroundColor: theme.card, borderRadius: CARD_RADIUS, overflow: "hidden" }}>{children}</View>;
}

function HubRow({ icon, label, value, href, testID, last = false }: { icon: IconName; label: string; value?: string; href: Href; testID: string; last?: boolean }) {
  const theme = useTheme();
  const router = useRouter();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={() => router.push(href)}
      android_ripple={{ color: theme.border }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 16,
        minHeight: 56,
        borderBottomColor: theme.border,
        borderBottomWidth: last ? 0 : 1,
      }}
    >
      <Icon name={icon} size={20} color={theme.brand} />
      <Text style={{ color: theme.text, flex: 1 }}>{label}</Text>
      {value ? (
        <Text testID={`${testID}-value`} style={{ color: theme.muted }}>
          {value}
        </Text>
      ) : null}
      <Icon name="viewAll" size={18} color={theme.muted} />
    </Pressable>
  );
}

function AlbumRow({ album, subtitle, onPress, last }: { album: UserAlbumInfo; subtitle: string; onPress: () => void; last: boolean }) {
  const theme = useTheme();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  return (
    <Pressable
      testID={`shared-album-${album.id}`}
      accessibilityRole="button"
      onPress={onPress}
      android_ripple={{ color: theme.border }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderBottomColor: theme.border,
        borderBottomWidth: last ? 0 : 1,
      }}
    >
      <Image
        testID={`shared-album-${album.id}-cover`}
        style={{ width: COVER, height: COVER, borderRadius: 10, backgroundColor: theme.card }}
        source={album.cover_photo ? { uri: squareThumbnailUrl(serverAddress(), album.cover_photo.image_hash), headers } : undefined}
        contentFit="cover"
      />
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text }} numberOfLines={1}>
          {album.title}
        </Text>
        <Text testID={`shared-album-${album.id}-subtitle`} style={{ color: theme.muted, fontSize: 13 }} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Icon name="viewAll" size={18} color={theme.muted} />
    </Pressable>
  );
}

function SectionLabel({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={{ paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8, color: theme.muted, fontWeight: "600", fontSize: 13 }}>{children}</Text>;
}

export function SharingScreen({ initialTab = "byMe" }: { initialTab?: Tab }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [pending, setPending] = useState<PendingUnshare | null>(null);

  const photosByMe = useSharedPhotosByMeQuery(tab === "byMe");
  const photosWithMe = useSharedPhotosWithMeQuery(tab === "withMe");
  const albumsByMe = useSharedAlbumsByMeQuery(tab === "byMe");
  const albumsWithMe = useSharedAlbumsWithMeQuery(tab === "withMe");
  const unshare = usePhotoSharingMutation();

  const photosQuery = tab === "byMe" ? photosByMe : photosWithMe;
  const albumsQuery = tab === "byMe" ? albumsByMe : albumsWithMe;
  const byMeRows = useMemo(() => photosByMe.data ?? [], [photosByMe.data]);

  const items = useMemo(() => {
    if (tab === "byMe") return uniqueItems(byMeRows.map((s) => pigPhotoToItem(s.photo)));
    return uniqueItems((photosWithMe.data ?? []).map(pigPhotoToItem));
  }, [tab, byMeRows, photosWithMe.data]);

  const runUnshare = (imageHashes: string[], users: SimpleUser[], done: () => void) => {
    setPending(null);
    done();
    unshare.mutate({ imageHashes, userIds: users.map((u) => u.id), shared: false });
  };

  const confirmUnshare = (imageHashes: string[], user: SimpleUser, done: () => void) =>
    Alert.alert(
      t("sharing.unshareTitle"),
      t("sharing.unshareMessage", { count: imageHashes.length, name: userDisplayName(user) }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("sharing.stopSharing"), style: "destructive", onPress: () => runUnshare(imageHashes, [user], done) },
      ]
    );

  const unshareAction: GridExtraAction = {
    key: "unshare",
    label: t("sharing.stopSharing"),
    icon: "leave",
    destructive: true,
    onlineOnly: true,
    run: ({ imageHashes }, done) => {
      const recipients = recipientsOf(byMeRows, imageHashes);
      if (recipients.length === 0) return;
      if (recipients.length === 1) confirmUnshare(imageHashes, recipients[0], done);
      else setPending({ imageHashes, recipients, done });
    },
  };
  const selection = useGridSelection({}, undefined, tab === "byMe" ? [unshareAction] : []);

  const albums = albumsQuery.data ?? [];
  const ownAlbums = useUserAlbumsQuery();
  const photoLinks = usePhotoShareLinksQuery(tab === "byMe");
  const { given } = useLibraryShares(tab === "byMe");
  const names = useNameShares();
  const publicCount = (ownAlbums.data ?? []).filter((album) => album.public).length + (photoLinks.data ?? []).length;
  const sharedPeople = useSharedPeopleQuery(tab === "withMe");
  const sharedPlaces = useSharedGroupsQuery("places", tab === "withMe");
  const sharedThings = useSharedGroupsQuery("things", tab === "withMe");
  const groupCount = tab === "withMe" ? [sharedPeople, sharedPlaces, sharedThings].reduce((sum, q) => sum + (q.data?.length ?? 0), 0) : 0;
  const nameCount = tab === "byMe" ? names.given.length : names.received.length;
  const nothingShared = albums.length === 0 && groupCount === 0 && nameCount === 0;

  const albumSubtitle = (album: UserAlbumInfo) => {
    const photos = t("sharing.photoCount", { count: album.photo_count });
    const who = tab === "byMe" ? album.shared_to.map(userDisplayName).join(", ") : userDisplayName(album.owner);
    return who ? `${photos} · ${who}` : photos;
  };

  const header = (
    <View>
      {tab === "byMe" ? (
        <GroupCard>
          <HubRow
            testID="sharing-links"
            icon="public"
            label={t("sharing.links")}
            value={ownAlbums.data && photoLinks.data ? String(publicCount) : undefined}
            href="/sharing/links"
          />
          <HubRow
            testID="sharing-library"
            icon="library"
            label={t("librarySharing.title")}
            value={given.length > 0 ? t("sharing.libraryOn", { count: given.length }) : t("sharing.libraryOff")}
            href="/sharing/library"
          />
          <HubRow
            testID="sharing-names"
            icon="people"
            label={t("nameSharing.title")}
            value={names.given.length > 0 ? t("sharing.libraryOn", { count: names.given.length }) : t("sharing.libraryOff")}
            href="/sharing/names"
            last
          />
        </GroupCard>
      ) : (
        <>
          <GroupCard>
            <HubRow
              testID="sharing-library"
              icon="library"
              label={t("librarySharing.librariesWithYou")}
              href="/sharing/library"
              last={names.received.length === 0}
            />
            {names.received.length > 0 ? (
              <HubRow
                testID="sharing-names"
                icon="people"
                label={t("nameSharing.title")}
                value={names.received.map((share) => userDisplayName(share.owner)).join(", ")}
                href="/sharing/names"
                last
              />
            ) : null}
          </GroupCard>
          <SharedWithMeSections enabled />
        </>
      )}
      {albums.length > 0 ? (
        <View>
          <SectionLabel>{`${t("sharing.albums")} · ${albums.length}`}</SectionLabel>
          <GroupCard>
            {albums.map((a, index) => (
              <AlbumRow
                key={a.id}
                album={a}
                subtitle={albumSubtitle(a)}
                onPress={() => router.push(`/albums/user/${a.id}`)}
                last={index === albums.length - 1}
              />
            ))}
          </GroupCard>
        </View>
      ) : null}
      {items.length > 0 ? <SectionLabel>{`${t("sharing.photos")} · ${items.length}`}</SectionLabel> : null}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("sharing.title")} fallback="/albums" />
      <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <View style={{ flexDirection: "row", backgroundColor: theme.card, borderRadius: 10, padding: 4 }}>
          {(["byMe", "withMe"] as const).map((key) => (
            <Pressable
              key={key}
              testID={`sharing-tab-${key}`}
              onPress={() => {
                selection.clear();
                setTab(key);
              }}
              style={{ flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: tab === key ? theme.background : "transparent", alignItems: "center" }}
            >
              <Text style={{ color: tab === key ? theme.text : theme.muted, fontWeight: "600" }}>
                {key === "byMe" ? t("sharing.byMe") : t("sharing.withMe")}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <OnlinePhotoGrid
          testID="sharing-grid"
          items={items}
          isLoading={photosQuery.isLoading || albumsQuery.isLoading}
          isError={photosQuery.isError}
          onRetry={() => void photosQuery.refetch()}
          emptyMessage={nothingShared ? (tab === "byMe" ? t("sharing.emptyByMe") : t("sharing.emptyWithMe")) : null}
          ListHeaderComponent={header}
          selection={tab === "byMe" ? selection : undefined}
        />
      </View>
      {selection.overlay}
      <OptionSheet
        visible={pending != null}
        title={t("sharing.stopSharingWith")}
        testID="unshare-recipients"
        onClose={() => setPending(null)}
        options={
          pending
            ? [
                ...pending.recipients.map((user) => ({
                  key: `user-${user.id}`,
                  label: userDisplayName(user),
                  onPress: () => runUnshare(pending.imageHashes, [user], pending.done),
                })),
                {
                  key: "everyone",
                  label: t("sharing.everyone"),
                  destructive: true,
                  onPress: () => runUnshare(pending.imageHashes, pending.recipients, pending.done),
                },
              ]
            : []
        }
      />
    </SafeAreaView>
  );
}
