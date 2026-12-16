import { useCallback, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Text, View, type LayoutChangeEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSiteSettingsQuery } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useReactiveQuery } from "@/db/provider";
import { photoRoute } from "@/features/viewer/route";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { CELL_PX, clusterTap, hitCluster, mergeCells, type MapCell } from "./clusters";
import { mirrorLocatedExtent, mirrorMapCells } from "./mapCells";
import {
  fitView,
  unproject,
  viewAt,
  viewBounds,
  MIN_MAP_ZOOM,
  type GeoBounds,
  type LatLon,
  type MapSize,
  type MapView,
} from "./mapGeometry";
import { ClusterMarker, hitCircle, PlaceCircle, type MapCircle } from "./MapOverlays";
import { NewPlacePanel, type PlaceDraft } from "./NewPlacePanel";
import { SpotCard } from "./SpotCard";
import { TileMap } from "./TileMap";
import { NEW_PLACE_RADIUS_M, useUserPlaces } from "./useUserPlaces";

const FIT_PADDING = 48;
const FIT_MAX_ZOOM = 15;
const FOCUS_ZOOM = 16;
const WORLD_CENTRE: LatLon = { lat: 30, lon: 0 };
const NO_CELLS: MapCell[] = [];

function roundBounds(bounds: GeoBounds): number[] {
  return [bounds.south, bounds.west, bounds.north, bounds.east].map((edge) => Math.round(edge * 1e4) / 1e4);
}

export function PlacesMapScreen({ focus }: { focus?: LatLon & { zoom?: number } }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const ownerId = useAuthStore((s) => s.userId) ?? 0;
  const pushToast = useToastStore((s) => s.push);
  const settings = useSiteSettingsQuery();
  const mapsDisabled = settings.data?.map_tile_provider === "none";
  const places = useUserPlaces();

  const [size, setSize] = useState<MapSize | null>(null);
  const [view, setView] = useState<MapView | null>(null);
  const [spot, setSpot] = useState<GeoBounds | null>(null);
  const [draft, setDraft] = useState<PlaceDraft | null>(null);

  const extent = useReactiveQuery(["map-extent", ownerId], (db) => mirrorLocatedExtent(db, ownerId), null, {
    tables: ["remote_photo"],
  });

  if (view === null && size !== null && !extent.loading) {
    setView(
      focus
        ? viewAt(focus, focus.zoom ?? FOCUS_ZOOM, size.height)
        : extent.data
          ? fitView(extent.data, size, FIT_PADDING, FIT_MAX_ZOOM)
          : viewAt(WORLD_CENTRE, MIN_MAP_ZOOM, size.height)
    );
  }

  const bounds = view && size ? viewBounds(view, size, CELL_PX) : null;
  const cells = useReactiveQuery(
    ["map-cells", ownerId, view?.zoom ?? 0, ...(bounds ? roundBounds(bounds) : [])],
    (db) => (view && bounds ? mirrorMapCells(db, ownerId, bounds, view.zoom) : Promise.resolve(NO_CELLS)),
    NO_CELLS,
    { tables: ["remote_photo"], keepPrevious: true }
  );
  const clusters = useMemo(() => (view ? mergeCells(cells.data, view) : []), [cells.data, view]);

  const circles = useMemo<MapCircle[]>(
    () =>
      (places.data ?? []).map((place) => ({
        key: String(place.id),
        lat: place.center_lat,
        lon: place.center_lon,
        radiusM: place.radius_m,
        label: place.name,
      })),
    [places.data]
  );

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  }, []);

  const onTap = useCallback(
    (world: { x: number; y: number }) => {
      if (!view || !size) return;
      setSpot(null);
      const cluster = hitCluster(clusters, world);
      if (cluster) {
        const action = clusterTap(cluster, view, size);
        if (action.kind === "photo") {
          router.push(
            photoRoute({
              key: action.cover.photoId,
              photoId: action.cover.photoId,
              imageHash: action.cover.imageHash,
              type: action.cover.type,
            })
          );
        } else if (action.kind === "zoom") setView(action.view);
        else setSpot(action.bounds);
        return;
      }
      const circle = draft ? null : hitCircle(circles, world, view);
      if (circle) router.push(`/albums/places/mine/${circle.key}`);
    },
    [circles, clusters, draft, router, size, view]
  );

  const onLongPress = useCallback(
    (world: { x: number; y: number }) => {
      if (!view) return;
      if (!isOnline) {
        pushToast({ level: "info", message: t("places.createOffline") });
        return;
      }
      setSpot(null);
      setDraft({ center: unproject(world.x, world.y, view.zoom), radiusM: NEW_PLACE_RADIUS_M });
    },
    [isOnline, pushToast, t, view]
  );

  const draftCircle: MapCircle | null = draft
    ? { key: "draft", lat: draft.center.lat, lon: draft.center.lon, radiusM: draft.radiusM }
    : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={t("explore.places")}
        subtitle={isOnline && !mapsDisabled && !extent.loading && extent.data === null ? t("places.noLocatedPhotos") : null}
        fallback="/albums/places/all"
        testID="places-map-title"
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View testID="places-map" style={{ flex: 1 }} onLayout={onLayout}>
          {mapsDisabled ? (
            <View testID="places-map-disabled" style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8 }}>
              <Icon name="places" size={28} color={theme.muted} />
              <Text style={{ color: theme.muted }}>{t("viewer.mapsDisabled")}</Text>
            </View>
          ) : view && size ? (
            <TileMap view={view} size={size} onViewChange={setView} onTap={onTap} onLongPress={onLongPress}>
              {(origin) => (
                <>
                  {circles.map((circle) => (
                    <PlaceCircle key={circle.key} circle={circle} view={view} origin={origin} />
                  ))}
                  {draftCircle ? <PlaceCircle circle={draftCircle} view={view} origin={origin} draft /> : null}
                  {clusters.map((cluster) => (
                    <ClusterMarker key={cluster.key} cluster={cluster} origin={origin} />
                  ))}
                </>
              )}
            </TileMap>
          ) : null}
          {!mapsDisabled && !isOnline ? (
            <View
              testID="places-map-offline"
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 10,
                left: 10,
                right: 60,
                padding: 10,
                borderRadius: 10,
                backgroundColor: theme.background,
                borderWidth: 1,
                borderColor: theme.border,
              }}
            >
              <Text style={{ color: theme.text, fontSize: 12 }}>
                {t("places.mapOffline")}
              </Text>
            </View>
          ) : null}
          {!mapsDisabled && isOnline && !spot && !draft ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 10,
                bottom: 24,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 14,
                backgroundColor: theme.background,
                borderWidth: 1,
                borderColor: theme.border,
              }}
            >
              <Text testID="places-map-hint" style={{ color: theme.muted, fontSize: 12 }}>
                {t("places.longPressHint")}
              </Text>
            </View>
          ) : null}
          {spot && !draft ? <SpotCard ownerId={ownerId} bounds={spot} onClose={() => setSpot(null)} /> : null}
          {draft ? (
            <NewPlacePanel
              draft={draft}
              places={places.data ?? []}
              isOnline={isOnline}
              onRadiusChange={(radiusM) => setDraft({ ...draft, radiusM })}
              onClose={() => setDraft(null)}
            />
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
