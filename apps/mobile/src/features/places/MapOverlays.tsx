import { Text, View } from "react-native";
import { Image } from "expo-image";
import { mediaHeaders } from "@librephotos/api-client";
import { useThumbSource } from "@/components/useThumbSource";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { useTheme } from "@/theme";
import { countLabel, MARKER_SIZE, type MapCluster } from "./clusters";
import { metresPerPixel, nearestCopyX, project, type MapView } from "./mapGeometry";
import type { WorldOrigin } from "./TileMap";

const MIN_CIRCLE_PX = 7;

export function ClusterMarker({ cluster, origin }: { cluster: MapCluster; origin: WorldOrigin }) {
  const theme = useTheme();
  const token = useAccessToken();
  const base = serverAddress();
  const source = useThumbSource(
    { photoId: cluster.cover?.photoId ?? null, imageHash: cluster.cover?.imageHash ?? null },
    base
  );
  return (
    <View
      testID={`map-marker-${cluster.key}`}
      style={{
        position: "absolute",
        left: cluster.x - origin.x - MARKER_SIZE / 2,
        top: cluster.y - origin.y - MARKER_SIZE / 2,
        width: MARKER_SIZE,
        height: MARKER_SIZE,
        borderRadius: 10,
        borderWidth: 2,
        borderColor: "#fff",
        backgroundColor: theme.card,
        shadowColor: "#000",
        shadowOpacity: 0.3,
        shadowRadius: 3,
        shadowOffset: { width: 0, height: 1 },
        elevation: 3,
      }}
    >
      <Image
        source={source ? { uri: source, headers: mediaHeaders(token) } : undefined}
        style={{ width: "100%", height: "100%", borderRadius: 8 }}
        contentFit="cover"
        cachePolicy="disk"
      />
      {cluster.count > 1 ? (
        <View
          style={{
            position: "absolute",
            top: -8,
            right: -10,
            minWidth: 22,
            paddingHorizontal: 5,
            height: 20,
            borderRadius: 10,
            backgroundColor: theme.brand,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text testID={`map-marker-count-${cluster.key}`} style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>
            {countLabel(cluster.count)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export type MapCircle = { key: string; lat: number; lon: number; radiusM: number; label?: string };

export function circleGeometry(circle: MapCircle, view: MapView): { x: number; y: number; radius: number } {
  const point = project({ lat: circle.lat, lon: circle.lon }, view.zoom);
  const radius = Math.max(MIN_CIRCLE_PX, circle.radiusM / metresPerPixel(circle.lat, view.zoom));
  return { x: nearestCopyX(point.x, view), y: point.y, radius };
}

export function PlaceCircle({
  circle,
  view,
  origin,
  draft = false,
}: {
  circle: MapCircle;
  view: MapView;
  origin: WorldOrigin;
  draft?: boolean;
}) {
  const theme = useTheme();
  const { x, y, radius } = circleGeometry(circle, view);
  return (
    <>
      <View
        testID={`map-circle-${circle.key}`}
        style={{
          position: "absolute",
          left: x - origin.x - radius,
          top: y - origin.y - radius,
          width: radius * 2,
          height: radius * 2,
          borderRadius: radius,
          borderWidth: 2,
          borderStyle: draft ? "dashed" : "solid",
          borderColor: theme.brand,
          backgroundColor: draft ? "rgba(32,138,239,0.25)" : "rgba(32,138,239,0.15)",
        }}
      />
      {circle.label ? (
        <Text
          numberOfLines={1}
          style={{
            position: "absolute",
            left: x - origin.x - 60,
            top: y - origin.y - radius - 20,
            width: 120,
            textAlign: "center",
            fontSize: 12,
            fontWeight: "700",
            color: "#11181c",
            textShadowColor: "#fff",
            textShadowRadius: 3,
          }}
        >
          {circle.label}
        </Text>
      ) : null}
    </>
  );
}

export function hitCircle(
  circles: readonly MapCircle[],
  point: { x: number; y: number },
  view: MapView,
  minRadius = 18
): MapCircle | null {
  for (const circle of circles) {
    const { x, y, radius } = circleGeometry(circle, view);
    if (Math.hypot(point.x - x, point.y - y) <= Math.max(radius, minRadius)) return circle;
  }
  return null;
}
