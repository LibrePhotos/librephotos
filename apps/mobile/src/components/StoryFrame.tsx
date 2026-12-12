import { useMemo, type ReactNode } from "react";
import { Pressable, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useTranslation } from "react-i18next";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Icon } from "@/components/Icon";

const MANY_SEGMENTS = 30;
const CLOSE_DISTANCE = 120;
const CLOSE_VELOCITY = 900;

export function swipeCloses(translationY: number, velocityY: number): boolean {
  return translationY > CLOSE_DISTANCE || (translationY > 0 && velocityY > CLOSE_VELOCITY);
}

export function tapGoesBack(locationX: number, width: number): boolean {
  return locationX < width / 3;
}

export function segmentFills(count: number, index: number, progress: number): number[] {
  if (count > MANY_SEGMENTS) return [count === 0 ? 0 : (index + progress) / count];
  return Array.from({ length: count }, (_, i) => (i < index ? 1 : i === index ? progress : 0));
}

export function translucent(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return hex;
  const [red, green, blue] = [match[1], match[2], match[3]].map((part) => parseInt(part ?? "0", 16));
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function StoryProgress({
  count,
  index,
  progress,
  foreground = "#ffffff",
}: {
  count: number;
  index: number;
  progress: number;
  foreground?: string;
}) {
  const fills = segmentFills(count, index, progress);
  return (
    <View testID="story-progress" style={{ flexDirection: "row", gap: 4, paddingHorizontal: 8, paddingTop: 6 }}>
      {fills.map((fill, i) => (
        <View
          key={i}
          testID={`story-segment-${i}`}
          style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: translucent(foreground, 0.35), overflow: "hidden" }}
        >
          <View testID={`story-fill-${i}`} style={{ width: `${Math.round(fill * 100)}%`, height: 3, backgroundColor: foreground }} />
        </View>
      ))}
    </View>
  );
}

export function StoryFrame({
  count,
  index,
  progress,
  onPrevious,
  onNext,
  onHold,
  onClose,
  header,
  footer,
  scrim = false,
  background = "#000000",
  foreground = "#ffffff",
  children,
  testID,
}: {
  count: number;
  index: number;
  progress: number;
  onPrevious: () => void;
  onNext: () => void;
  onHold?: (held: boolean) => void;
  onClose: () => void;
  header?: ReactNode;
  footer?: ReactNode;
  scrim?: boolean;
  background?: string;
  foreground?: string;
  children: ReactNode;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const offset = useSharedValue(0);

  const swipeDown = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetY(15)
        .failOffsetX([-25, 25])
        .onUpdate((event) => {
          offset.set(Math.max(0, event.translationY));
        })
        .onEnd((event) => {
          if (swipeCloses(event.translationY, event.velocityY)) onClose();
          else offset.set(withTiming(0, { duration: 150 }));
        }),
    [offset, onClose]
  );

  const moved = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.get() }],
    opacity: 1 - Math.min(offset.get() / 600, 0.5),
  }));

  const tap = (event: GestureResponderEvent) => {
    if (tapGoesBack(event.nativeEvent.locationX, width)) onPrevious();
    else onNext();
  };

  return (
    <GestureDetector gesture={swipeDown}>
      <Animated.View testID={testID} style={[{ flex: 1, backgroundColor: background }, moved]}>
        <StatusBar style={foreground.toLowerCase() === "#ffffff" ? "light" : "dark"} />
        <Pressable
          testID={testID ? `${testID}-stage` : "story-stage"}
          accessibilityRole="button"
          accessibilityLabel={t("story.next")}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }, { name: "escape" }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === "decrement") onPrevious();
            else if (event.nativeEvent.actionName === "escape") onClose();
            else onNext();
          }}
          onPress={tap}
          onPressIn={() => onHold?.(true)}
          onPressOut={() => onHold?.(false)}
          onLongPress={() => undefined}
          delayLongPress={250}
          style={{ flex: 1 }}
        >
          {children}
        </Pressable>
        {scrim ? <TopScrim width={width} height={insets.top + 120} /> : null}
        <SafeAreaView pointerEvents="box-none" edges={["top"]} style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
          <StoryProgress count={count} index={index} progress={progress} foreground={foreground} />
          <View pointerEvents="box-none" style={{ flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 12, paddingTop: 8 }}>
            <View pointerEvents="none" style={{ flex: 1 }}>
              {header}
            </View>
            <Pressable
              testID={testID ? `${testID}-close` : "story-close"}
              accessibilityRole="button"
              accessibilityLabel={t("common.close")}
              onPress={onClose}
              hitSlop={10}
              style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="close" size={26} color={foreground} />
            </Pressable>
          </View>
        </SafeAreaView>
        {footer ? (
          <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: Math.max(insets.bottom, 48) + 16 }}>
            {footer}
          </View>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

function TopScrim({ width, height }: { width: number; height: number }) {
  return (
    <View testID="story-scrim" pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="story-scrim" x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor="#000000" stopOpacity={0.55} />
            <Stop offset={1} stopColor="#000000" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#story-scrim)" />
      </Svg>
    </View>
  );
}
