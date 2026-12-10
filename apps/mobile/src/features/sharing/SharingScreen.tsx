import { useMemo, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import {
  useSharedAlbumsByMeQuery,
  useSharedAlbumsWithMeQuery,
  useSharedPhotosByMeQuery,
  useSharedPhotosWithMeQuery,
  type SimpleUser,
} from "@librephotos/api-client";
import type { GridItem } from "@/components/MirrorGrid";
import { Icon, type IconName } from "@/components/Icon";
import { OnlinePhotoGrid } from "@/components/OnlinePhotoGrid";
import { OptionSheet } from "@/components/OptionSheet";
import { pigPhotoToItem } from "@/lib/pigPhoto";
import { userDisplayName } from "@/lib/sharing";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SharedWithMeSections } from "@/features/sharedWithMe/SharedWithMeSections";
import { useGridSelection, type GridExtraAction } from "@/features/selection/useGridSelection";
import { useTheme } from "@/theme";
import { recipientsOf, usePhotoSharingMutation } from "./unsharePhotos";

type Tab = "byMe" | "withMe";

type PendingUnshare = { imageHashes: string[]; recipients: SimpleUser[]; done: () => void };

function uniqueItems(items: GridItem[]): GridItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
}

function HubRow({ icon, label, href, testID }: { icon: IconName; label: string; href: Href; testID: string }) {
  const theme = useTheme();
  const router = useRouter();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={() => router.push(href)}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomColor: theme.border, borderBottomWidth: 1 }}
    >
      <Icon name={icon} size={20} color={theme.brand} />
      <Text style={{ color: theme.text, flex: 1 }}>{label}</Text>
      <Icon name="viewAll" size={18} color={theme.muted} />
    </Pressable>
  );
}

export function SharingScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("byMe");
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

  const header = (
    <View>
      {tab === "byMe" ? (
        <View style={{ paddingBottom: 8 }}>
          <HubRow testID="sharing-links" icon="public" label={t("sharing.links")} href="/sharing/links" />
          <HubRow testID="sharing-library" icon="library" label={t("librarySharing.title")} href="/sharing/library" />
        </View>
      ) : (
        <>
          <View style={{ paddingBottom: 8 }}>
            <HubRow testID="sharing-library" icon="library" label={t("librarySharing.librariesWithYou")} href="/sharing/library" />
          </View>
          <SharedWithMeSections enabled />
        </>
      )}
      {albums.length > 0 ? (
        <View style={{ paddingBottom: 8 }}>
          <Text style={{ paddingHorizontal: 16, paddingVertical: 6, color: theme.muted, fontWeight: "600", fontSize: 13 }}>
            {t("sharing.albums")}
          </Text>
          {albums.map((a) => (
            <Pressable
              key={a.id}
              testID={`shared-album-${a.id}`}
              onPress={() => router.push(`/albums/user/${a.id}`)}
              style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomColor: theme.border, borderBottomWidth: 1, flexDirection: "row", justifyContent: "space-between" }}
            >
              <Text style={{ color: theme.text }} numberOfLines={1}>
                {a.title}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>
                {tab === "byMe"
                  ? t("sharing.sharedWith", { name: `${a.shared_to.length}` })
                  : t("sharing.sharedBy", { name: `${a.owner.first_name || a.owner.username}` })}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {items.length > 0 ? (
        <Text style={{ paddingHorizontal: 16, paddingVertical: 6, color: theme.muted, fontWeight: "600", fontSize: 13 }}>
          {t("sharing.photos")}
        </Text>
      ) : null}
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
          emptyMessage={tab === "byMe" ? t("sharing.emptyByMe") : t("sharing.emptyWithMe")}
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
