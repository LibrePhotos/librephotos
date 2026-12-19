import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { bigThumbnailUrl, Media, squareThumbnailUrl, type Memory, type PigPhoto } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/theme";
import { memoryText } from "./memoryLabels";

export function coverUrl(base: string, photo: Pick<PigPhoto, "image_hash" | "type">): string {
  return photo.type === Media.VIDEO ? bigThumbnailUrl(base, photo.image_hash) : squareThumbnailUrl(base, photo.image_hash);
}

const SCRIM_BANDS = 12;
const SCRIM_DARKEST = 0.6;

export function scrimBands(count = SCRIM_BANDS, darkest = SCRIM_DARKEST): number[] {
  return Array.from({ length: count }, (_, band) => Number((darkest * ((band + 1) / count) ** 2).toFixed(3)));
}

function Scrim({ height, width }: { height: number; width: number }) {
  const bands = scrimBands();
  return (
    <View testID="memory-card-scrim" pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="memory-scrim" x1="0" y1="0" x2="0" y2="1">
            {bands.map((alpha, band) => (
              <Stop key={band} offset={band / (bands.length - 1)} stopColor="#000000" stopOpacity={alpha} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#memory-scrim)" />
      </Svg>
    </View>
  );
}

export function MemoryCard({
  memory,
  width,
  base,
  headers,
  onPress,
}: {
  memory: Memory;
  width: number;
  base: string;
  headers: Record<string, string>;
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const height = Math.round((width * 5) / 4);
  const { title, details } = memoryText(memory, (count) => t("memories.yearsAgo", { count }), i18n.language);

  return (
    <Pressable
      testID={`memory-card-${memory.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${t("memories.play")}: ${title}`}
      onPress={onPress}
      style={{ width, height, borderRadius: 14, overflow: "hidden", backgroundColor: theme.card }}
    >
      <Image
        style={{ width, height }}
        source={{ uri: coverUrl(base, memory.cover), headers }}
        contentFit="cover"
        cachePolicy="disk"
      />
      <Scrim width={width} height={Math.round(height * 0.6)} />
      <View pointerEvents="none" style={{ position: "absolute", left: 10, right: 44, bottom: 10 }}>
        <Text numberOfLines={2} style={{ color: "#ffffff", fontSize: 17, fontWeight: "800" }}>
          {title}
        </Text>
        {details ? (
          <Text numberOfLines={1} style={{ color: "rgba(255,255,255,0.85)", fontSize: 11, fontWeight: "600", marginTop: 2 }}>
            {details}
          </Text>
        ) : null}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          bottom: 8,
          right: 8,
          width: 30,
          height: 30,
          borderRadius: 15,
          backgroundColor: "rgba(0,0,0,0.45)",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="play" size={14} color="#ffffff" />
      </View>
    </Pressable>
  );
}
