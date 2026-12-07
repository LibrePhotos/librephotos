import { useMemo } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { mediaHeaders, squareThumbnailUrl, type UserPlace } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { useTheme } from "@/theme";
import { useUserPlaces } from "./useUserPlaces";

const TILE = 112;

export function YourPlacesRow() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const base = serverAddress();
  const places = useUserPlaces();

  const openMap = () => router.push("/albums/places/map");

  const renderPlace = (place: UserPlace) => {
    const cover = place.cover_photos[0];
    return (
      <Pressable
        testID={`your-place-${place.id}`}
        accessibilityRole="button"
        onPress={() => router.push(`/albums/places/mine/${place.id}`)}
        style={{ width: TILE }}
      >
        <View
          style={{
            width: TILE,
            height: TILE,
            borderRadius: 10,
            backgroundColor: theme.card,
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {cover ? (
            <Image
              source={{ uri: squareThumbnailUrl(base, cover.image_hash), headers }}
              style={{ width: TILE, height: TILE }}
              contentFit="cover"
              cachePolicy="disk"
            />
          ) : (
            <Icon name="pin" size={32} color={theme.muted} />
          )}
        </View>
        <Text numberOfLines={1} style={{ color: theme.text, fontWeight: "600", marginTop: 6 }}>
          {place.name}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 12 }}>{t("explore.photoCount", { count: place.photo_count })}</Text>
      </Pressable>
    );
  };

  const addTile = (
    <Pressable
      testID="your-places-add"
      accessibilityRole="button"
      accessibilityLabel={t("places.add")}
      onPress={openMap}
      style={{
        width: TILE,
        height: TILE,
        borderRadius: 10,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.border,
        alignItems: "center",
        justifyContent: "center",
        padding: 8,
        gap: 4,
      }}
    >
      <Icon name="zoomIn" size={24} color={theme.brand} />
      <Text style={{ color: theme.brand, fontWeight: "600", textAlign: "center", fontSize: 12 }}>{t("places.add")}</Text>
    </Pressable>
  );

  return (
    <View testID="places-header" style={{ paddingHorizontal: 4, paddingBottom: 12, gap: 12 }}>
      <Pressable
        testID="places-map-card"
        accessibilityRole="button"
        onPress={openMap}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          padding: 14,
          borderRadius: 12,
          backgroundColor: theme.card,
        }}
      >
        <Icon name="places" size={28} color={theme.brand} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontWeight: "700" }}>{t("places.mapTitle")}</Text>
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("places.mapCardHint")}</Text>
        </View>
        <Icon name="viewAll" size={20} color={theme.muted} />
      </Pressable>
      <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("places.yourPlaces")}</Text>
      {!isOnline && !places.data ? (
        <Text testID="your-places-offline" style={{ color: theme.muted }}>
          {t("places.yourPlacesOffline")}
        </Text>
      ) : places.isLoading ? (
        <ActivityIndicator color={theme.brand} />
      ) : (
        <FlatList
          testID="your-places-row"
          horizontal
          data={places.data ?? []}
          keyExtractor={(place) => String(place.id)}
          renderItem={({ item }) => renderPlace(item)}
          ListFooterComponent={addTile}
          contentContainerStyle={{ gap: 10 }}
          showsHorizontalScrollIndicator={false}
        />
      )}
      <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("places.fromLibrary")}</Text>
    </View>
  );
}
