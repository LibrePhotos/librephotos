import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useThumbSource } from "./useThumbSource";
import { Icon } from "./Icon";
import { formatDuration } from "@/lib/format";
import { useTheme } from "@/theme";

export const TILE_FOCUS = { top: "10%", left: "50%" } as const;

/** Normalized grid item — the shape every mirror query maps onto for display. */
export type GridItem = {
  key: string;
  photoId: string | null;
  imageHash: string | null;
  type: string | null;
  aspectRatio: number | null;
  dominantColor: string | null;
  thumbhash: string | null;
  localUri: string | null;
  /**
   * Uploaded, but the server is still making its thumbnail (#2740). Only the
   * merged timeline knows; every other grid leaves it unset.
   */
  processing?: boolean;
  isFavorite?: boolean;
  rating?: number;
  isRaw?: boolean;
  ownerId?: number;
  durationMs?: number | null;
};

export function showsFavorite(item: Pick<GridItem, "isFavorite" | "rating">, favoriteMinRating: number | null): boolean {
  if (item.isFavorite !== undefined) return item.isFavorite;
  return favoriteMinRating !== null && item.rating !== undefined && item.rating > 0 && item.rating >= favoriteMinRating;
}

/** Which corner badge a tile carries. */
export type TileBadge = "processing" | "local" | null;

/**
 * A camera-roll photo the server does not show yet: still processing after its
 * upload (hourglass), or only on this phone (↑). A server photo has no badge.
 */
export function tileBadge(item: Pick<GridItem, "photoId" | "processing">): TileBadge {
  if (item.photoId !== null) return null;
  return item.processing ? "processing" : "local";
}

/**
 * One photo thumbnail. Resolves local-first: a camera-roll asset renders from
 * its `ph://`/`content://` uri, a prefetched remote thumb from its cached file
 * (thumb_cache), otherwise the network media endpoint (expo-image disk-caches).
 */
export function PhotoTile({
  item,
  width,
  height,
  serverAddress,
  headers,
  onPress,
  onLongPress,
  selectionActive = false,
  selected = false,
  favoriteMinRating = null,
}: {
  item: GridItem;
  width: number;
  height: number;
  serverAddress: string;
  headers: Record<string, string>;
  onPress?: (item: GridItem) => void;
  onLongPress?: (item: GridItem) => void;
  selectionActive?: boolean;
  selected?: boolean;
  favoriteMinRating?: number | null;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const uri = useThumbSource(item, serverAddress);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const failed = uri === null || (uri !== undefined && failedUri === uri);
  const noPreview = failed && !item.thumbhash;
  const badge = tileBadge(item);
  const isVideo = item.type === "video";
  const inset = selectionActive && selected ? 6 : 0;
  return (
    <Pressable
      testID={`tile-${item.key}`}
      onPress={() => onPress?.(item)}
      onLongPress={() => onLongPress?.(item)}
      delayLongPress={250}
      style={{ width, height, backgroundColor: inset ? "rgba(32,138,239,0.18)" : undefined }}
    >
      <View style={{ flex: 1, margin: inset, borderRadius: inset ? 6 : 0, overflow: "hidden" }}>
        {noPreview ? (
          <View
            testID={`no-preview-${item.key}`}
            accessible
            accessibilityLabel={t("timeline.noPreview")}
            style={{ flex: 1, backgroundColor: theme.card, alignItems: "center", justifyContent: "center" }}
          >
            <View style={{ opacity: 0.6 }}>
              <Icon name={isVideo ? "film" : "photo"} size={28} color={theme.muted} />
            </View>
          </View>
        ) : (
          <Image
            testID={`thumb-${item.key}`}
            style={{ width: "100%", height: "100%", backgroundColor: item.dominantColor ?? theme.card }}
            source={uri ? { uri, headers } : undefined}
            placeholder={item.thumbhash ? { thumbhash: item.thumbhash } : undefined}
            placeholderContentFit="cover"
            recyclingKey={item.key}
            contentFit="cover"
            contentPosition={TILE_FOCUS}
            cachePolicy="disk"
            transition={120}
            onError={() => {
              if (uri) setFailedUri(uri);
            }}
          />
        )}
      </View>
      {showsFavorite(item, favoriteMinRating) ? (
        <View
          testID={`favorite-badge-${item.key}`}
          accessible
          accessibilityLabel={t("timeline.favoriteBadge")}
          style={{ position: "absolute", left: 4 + inset, bottom: 3 + inset }}
        >
          <Text style={BADGE_SHADOW}>
            <Icon name="star" size={16} color="#fff" />
          </Text>
        </View>
      ) : null}
      {isVideo ? (
        <VideoBadge testID={`video-badge-${item.key}`} durationMs={item.durationMs} inset={inset} color={noPreview ? theme.muted : "#fff"} />
      ) : null}
      {!isVideo && item.isRaw ? (
        <View testID={`raw-badge-${item.key}`} pointerEvents="none" style={[BADGE_PILL, { position: "absolute", right: 4 + inset, top: 4 + inset }]}>
          <Text style={[BADGE_TEXT, BADGE_SHADOW]}>{t("timeline.rawBadge")}</Text>
        </View>
      ) : null}
      {/* Uploaded, and the server is still making the thumbnail: an hourglass
          rather than the ↑, which would claim the photo is only on this phone.
          Both go once a delta sync brings the server photo in ready. */}
      {badge === "processing" ? (
        <View
          testID={`processing-badge-${item.key}`}
          accessible
          accessibilityLabel={t("timeline.processingOnServer")}
          style={{
            position: "absolute",
            right: 3,
            bottom: 3,
            width: 14,
            height: 14,
            borderRadius: 7,
            backgroundColor: "#208AEF",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="processing" size={9} color="#fff" />
        </View>
      ) : null}
      {/* Local-only asset (no remote counterpart yet): pending-upload badge.
          Flips off once the uploaded/exists-matched server row arrives on the
          next delta sync and the merged-timeline join absorbs this row. */}
      {badge === "local" ? (
        <View
          testID={`local-badge-${item.key}`}
          style={{
            position: "absolute",
            right: 3,
            bottom: 3,
            width: 14,
            height: 14,
            borderRadius: 7,
            backgroundColor: "#22c55e",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: "#fff", fontSize: 9, fontWeight: "900", lineHeight: 11 }}>↑</Text>
        </View>
      ) : null}
      {selectionActive ? (
        <View
          testID={`select-mark-${item.key}`}
          style={{ position: "absolute", left: 4, top: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: selected ? "#fff" : "rgba(0,0,0,0.2)", alignItems: "center", justifyContent: "center" }}
        >
          <Icon name={selected ? "checkCircle" : "circle"} size={22} color={selected ? "#208AEF" : "#fff"} />
        </View>
      ) : null}
    </Pressable>
  );
}

const BADGE_SHADOW = { textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } } as const;

const BADGE_TEXT = { color: "#fff", fontSize: 11, fontWeight: "600" } as const;

const BADGE_PILL = { backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 } as const;

function VideoBadge({ durationMs, inset, color, testID }: { durationMs?: number | null; inset: number; color: string; testID: string }) {
  const duration = formatDuration(durationMs);
  const shadow = color === "#fff" ? BADGE_SHADOW : null;
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={[
        shadow ? BADGE_PILL : null,
        { position: "absolute", right: 4 + inset, top: 4 + inset, flexDirection: "row", alignItems: "center", gap: 3 },
      ]}
    >
      <Text style={shadow}>
        <Icon name="play" size={12} color={color} />
      </Text>
      {duration ? <Text style={[BADGE_TEXT, { color }, shadow]}>{duration}</Text> : null}
    </View>
  );
}
