import { useMemo } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { mediaHeaders } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { useThumbSource } from "@/components/useThumbSource";
import { useReactiveQuery } from "@/db/provider";
import { photoRoute } from "@/features/viewer/route";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { useTheme } from "@/theme";
import { mirrorSpotPhotos, type SpotPhoto, type SpotPhotos } from "./mapCells";
import type { GeoBounds } from "./mapGeometry";

const THUMB = 72;
const NO_PHOTOS: SpotPhotos = { photos: [], total: 0 };

function SpotThumb({ photo, headers }: { photo: SpotPhoto; headers: Record<string, string> }) {
  const router = useRouter();
  const { t } = useTranslation();
  const theme = useTheme();
  const uri = useThumbSource({ photoId: photo.id, imageHash: photo.image_hash }, serverAddress());
  return (
    <Pressable
      testID={`spot-photo-${photo.id}`}
      accessibilityRole="button"
      accessibilityLabel={t("places.openPhoto")}
      onPress={() =>
        router.push(photoRoute({ key: photo.id, photoId: photo.id, imageHash: photo.image_hash, type: photo.type }))
      }
    >
      <Image
        source={uri ? { uri, headers } : undefined}
        style={{ width: THUMB, height: THUMB, borderRadius: 8, backgroundColor: theme.background }}
        contentFit="cover"
        cachePolicy="disk"
      />
    </Pressable>
  );
}

export function SpotCard({
  ownerId,
  bounds,
  onClose,
}: {
  ownerId: number;
  bounds: GeoBounds;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const { data, loading } = useReactiveQuery(
    ["map-spot", ownerId, bounds.south, bounds.west, bounds.north, bounds.east],
    (db) => mirrorSpotPhotos(db, ownerId, bounds),
    NO_PHOTOS,
    { tables: ["remote_photo"] }
  );
  return (
    <View
      testID="map-spot-card"
      style={{
        position: "absolute",
        left: 12,
        right: 12,
        bottom: 12,
        padding: 12,
        borderRadius: 14,
        backgroundColor: theme.background,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ flex: 1, color: theme.text, fontWeight: "700" }}>
          {loading && data.total === 0 ? t("common.loading") : t("places.photosHere", { count: data.total })}
        </Text>
        <Pressable
          testID="map-spot-close"
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={onClose}
          hitSlop={8}
        >
          <Icon name="close" size={20} color={theme.muted} />
        </Pressable>
      </View>
      <FlatList
        horizontal
        data={data.photos}
        keyExtractor={(photo) => photo.id}
        contentContainerStyle={{ gap: 6 }}
        showsHorizontalScrollIndicator={false}
        renderItem={({ item }) => <SpotThumb photo={item} headers={headers} />}
      />
      {data.total > data.photos.length ? (
        <Text style={{ color: theme.muted, fontSize: 12 }}>
          {t("places.spotMore", { count: data.total - data.photos.length })}
        </Text>
      ) : null}
    </View>
  );
}
