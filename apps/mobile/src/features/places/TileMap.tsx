import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/theme";
import {
  clampY,
  focalOffset,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  pinchAnchor,
  pinchCentre,
  snapSteps,
  TILE_SIZE,
  toWorld,
  worldTiles,
  zoomView,
  type MapSize,
  type MapView,
  type WorldTile,
} from "./mapGeometry";

export const OSM_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright";
const ORIGIN_DRIFT = 50_000;
const SNAP_MS = 140;

export type WorldOrigin = { zoom: number; x: number; y: number };
type Backdrop = { origin: WorldOrigin; tiles: WorldTile[] };

function originAt(view: MapView): WorldOrigin {
  return { zoom: view.zoom, x: Math.round(view.x), y: Math.round(view.y) };
}

function TileImage({ tile, origin }: { tile: WorldTile; origin: WorldOrigin }) {
  return (
    <Image
      testID={`map-tile-${tile.key}`}
      source={{ uri: tile.url }}
      style={{
        position: "absolute",
        left: tile.left - origin.x,
        top: tile.top - origin.y,
        width: TILE_SIZE,
        height: TILE_SIZE,
      }}
      contentFit="cover"
      cachePolicy="disk"
      transition={120}
    />
  );
}

export function TileMap({
  view,
  size,
  onViewChange,
  onTap,
  onLongPress,
  children,
  testID = "tile-map",
}: {
  view: MapView;
  size: MapSize;
  onViewChange: (view: MapView) => void;
  onTap?: (world: { x: number; y: number }) => void;
  onLongPress?: (world: { x: number; y: number }) => void;
  children?: (origin: WorldOrigin) => ReactNode;
  testID?: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const x = useSharedValue(view.x);
  const y = useSharedValue(view.y);
  const scale = useSharedValue(1);
  const panLastX = useSharedValue(0);
  const panLastY = useSharedValue(0);
  const pinchStart = useSharedValue(1);
  const zoom = useSharedValue(view.zoom);
  const pinching = useSharedValue(false);
  const anchorX = useSharedValue(view.x);
  const anchorY = useSharedValue(view.y);
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);

  const tiles = useMemo(() => worldTiles(view, size), [view, size]);
  const [layer, setLayer] = useState<Backdrop>(() => ({ origin: originAt(view), tiles }));
  const [backdrop, setBackdrop] = useState<Backdrop | null>(null);
  if (layer.tiles !== tiles) {
    const zoomed = layer.origin.zoom !== view.zoom;
    const drifted = Math.abs(view.x - layer.origin.x) > ORIGIN_DRIFT || Math.abs(view.y - layer.origin.y) > ORIGIN_DRIFT;
    if (zoomed) setBackdrop(layer);
    else if (backdrop) setBackdrop(null);
    setLayer({ origin: zoomed || drifted ? originAt(view) : layer.origin, tiles });
  }
  const origin = layer.origin;

  useEffect(() => {
    x.set(view.x);
    y.set(view.y);
    scale.set(1);
    zoom.set(view.zoom);
  }, [view, x, y, scale, zoom]);

  const commitPan = useCallback(
    (nextX: number, nextY: number) => {
      onViewChange({ zoom: view.zoom, x: nextX, y: clampY(nextY, view.zoom, size.height) });
    },
    [onViewChange, size.height, view.zoom]
  );

  const commitZoom = useCallback(
    (steps: number, atX: number, atY: number) => {
      onViewChange(zoomView({ zoom: view.zoom, x: atX, y: atY }, view.zoom + steps, size.height));
    },
    [onViewChange, size.height, view.zoom]
  );

  const tapAt = useCallback(
    (px: number, py: number) => onTap?.(toWorld({ x: px, y: py }, view, size)),
    [onTap, size, view]
  );

  const longPressAt = useCallback(
    (px: number, py: number) => onLongPress?.(toWorld({ x: px, y: py }, view, size)),
    [onLongPress, size, view]
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .withTestId(`${testID}-pan`)
      .minDistance(4)
      .onStart(() => {
        panLastX.set(0);
        panLastY.set(0);
      })
      .onUpdate((e) => {
        const dx = e.translationX - panLastX.get();
        const dy = e.translationY - panLastY.get();
        panLastX.set(e.translationX);
        panLastY.set(e.translationY);
        if (pinching.get()) return;
        x.set(x.get() - dx / scale.get());
        y.set(y.get() - dy / scale.get());
      })
      .onEnd(() => {
        if (!pinching.get() && scale.get() === 1) runOnJS(commitPan)(x.get(), y.get());
      });
    const pinch = Gesture.Pinch()
      .withTestId(`${testID}-pinch`)
      .onStart((e) => {
        const focal = focalOffset(e.focalX, e.focalY, size);
        const anchor = pinchAnchor({ x: x.get(), y: y.get() }, focal, scale.get());
        pinching.set(true);
        pinchStart.set(scale.get());
        anchorX.set(anchor.x);
        anchorY.set(anchor.y);
        focalX.set(focal.x);
        focalY.set(focal.y);
      })
      .onUpdate((e) => {
        const minScale = 2 ** (MIN_MAP_ZOOM - zoom.get());
        const maxScale = 2 ** (MAX_MAP_ZOOM - zoom.get());
        const next = Math.min(maxScale, Math.max(minScale, pinchStart.get() * e.scale));
        const focal = focalOffset(e.focalX, e.focalY, size);
        const centre = pinchCentre({ x: anchorX.get(), y: anchorY.get() }, focal, next);
        focalX.set(focal.x);
        focalY.set(focal.y);
        scale.set(next);
        x.set(centre.x);
        y.set(centre.y);
      })
      .onEnd(() => {
        const steps = snapSteps(scale.get(), zoom.get());
        const target = 2 ** steps;
        const centre = pinchCentre({ x: anchorX.get(), y: anchorY.get() }, { x: focalX.get(), y: focalY.get() }, target);
        x.set(withTiming(centre.x, { duration: SNAP_MS }));
        y.set(withTiming(centre.y, { duration: SNAP_MS }));
        scale.set(
          withTiming(target, { duration: SNAP_MS }, (finished) => {
            pinching.set(false);
            if (!finished) return;
            if (steps !== 0) runOnJS(commitZoom)(steps, centre.x, centre.y);
            else runOnJS(commitPan)(centre.x, centre.y);
          })
        );
      });
    const tap = Gesture.Tap()
      .withTestId(`${testID}-tap`)
      .onStart((e) => {
        runOnJS(tapAt)(e.x, e.y);
      });
    const longPress = Gesture.LongPress()
      .withTestId(`${testID}-long-press`)
      .minDuration(450)
      .onStart((e) => {
        runOnJS(longPressAt)(e.x, e.y);
      });
    return Gesture.Race(Gesture.Simultaneous(pan, pinch), Gesture.Exclusive(longPress, tap));
  }, [
    anchorX,
    anchorY,
    commitPan,
    commitZoom,
    focalX,
    focalY,
    longPressAt,
    pinchStart,
    pinching,
    scale,
    size,
    panLastX,
    panLastY,
    tapAt,
    testID,
    x,
    y,
    zoom,
  ]);

  const worldStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }, { translateX: origin.x - x.get() }, { translateY: origin.y - y.get() }],
  }));

  const backdropFactor = backdrop ? 2 ** (origin.zoom - backdrop.origin.zoom) : 1;

  return (
    <View testID={testID} style={{ width: size.width, height: size.height, overflow: "hidden", backgroundColor: theme.card }}>
      <GestureDetector gesture={gesture}>
        <View style={{ flex: 1 }} collapsable={false}>
          <Animated.View
            pointerEvents="none"
            style={[{ position: "absolute", left: size.width / 2, top: size.height / 2, width: 0, height: 0 }, worldStyle]}
          >
            {backdrop ? (
              <View
                style={{
                  position: "absolute",
                  left: backdrop.origin.x * backdropFactor - origin.x,
                  top: backdrop.origin.y * backdropFactor - origin.y,
                  width: 0,
                  height: 0,
                  transform: [{ scale: backdropFactor }],
                }}
              >
                {backdrop.tiles.map((tile) => (
                  <TileImage key={tile.key} tile={tile} origin={backdrop.origin} />
                ))}
              </View>
            ) : null}
            {layer.tiles.map((tile) => (
              <TileImage key={tile.key} tile={tile} origin={origin} />
            ))}
            {children?.(origin)}
          </Animated.View>
        </View>
      </GestureDetector>
      <View style={{ position: "absolute", right: 10, top: 10, gap: 8 }}>
        {(
          [
            { steps: 1, icon: "zoomIn", label: t("places.zoomIn"), disabled: view.zoom >= MAX_MAP_ZOOM },
            { steps: -1, icon: "zoomOut", label: t("places.zoomOut"), disabled: view.zoom <= MIN_MAP_ZOOM },
          ] as const
        ).map((button) => (
          <Pressable
            key={button.icon}
            testID={`${testID}-zoom-${button.steps > 0 ? "in" : "out"}`}
            accessibilityRole="button"
            accessibilityLabel={button.label}
            accessibilityState={{ disabled: button.disabled }}
            disabled={button.disabled}
            onPress={() => commitZoom(button.steps, view.x, view.y)}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.border,
              alignItems: "center",
              justifyContent: "center",
              opacity: button.disabled ? 0.4 : 1,
            }}
          >
            <Icon name={button.icon} size={22} color={theme.text} />
          </Pressable>
        ))}
      </View>
      <Pressable
        testID={`${testID}-attribution`}
        accessibilityRole="link"
        onPress={() => void Linking.openURL(OSM_COPYRIGHT_URL)}
        style={{
          position: "absolute",
          right: 0,
          bottom: 0,
          paddingHorizontal: 6,
          paddingVertical: 2,
          backgroundColor: "rgba(255,255,255,0.8)",
          borderTopLeftRadius: 6,
        }}
      >
        <Text style={{ fontSize: 11, color: "#333" }}>{t("places.osmAttribution")}</Text>
      </Pressable>
    </View>
  );
}
