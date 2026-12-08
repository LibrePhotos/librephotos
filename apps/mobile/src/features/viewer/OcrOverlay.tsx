import { useCallback, useRef } from "react";
import { Pressable } from "react-native";
import type { ImageSource } from "expo-image";
import { useTranslation } from "react-i18next";
import type { PhotoOcrBlock } from "@librephotos/api-client";
import { containedRect } from "./FaceOverlay";
import { placeOcrBlocks } from "./ocrLayout";
import { useImagePixelSize } from "./useImagePixelSize";

const REPEAT_MS = 600;

export function OcrOverlay({
  blocks,
  textSpace,
  boxWidth,
  boxHeight,
  onCopy,
}: {
  blocks: readonly PhotoOcrBlock[];
  textSpace: ImageSource;
  boxWidth: number;
  boxHeight: number;
  onCopy: (text: string) => void;
}) {
  const { t } = useTranslation();
  const size = useImagePixelSize(textSpace);
  const lastCopy = useRef<{ index: number; at: number } | null>(null);
  const copy = useCallback(
    (index: number, text: string) => {
      const now = Date.now();
      const last = lastCopy.current;
      lastCopy.current = { index, at: now };
      if (last && last.index === index && now - last.at < REPEAT_MS) return;
      onCopy(text);
    },
    [onCopy]
  );
  const placed = placeOcrBlocks(blocks, containedRect(size?.width, size?.height, boxWidth, boxHeight));
  return placed.map((block, index) => (
    <Pressable
      key={`${index}-${block.text}`}
      testID={`viewer-ocr-block-${index}`}
      onPress={() => copy(index, block.text)}
      accessibilityRole="button"
      accessibilityLabel={t("viewer.liveTextCopyBlock", { text: block.text })}
      style={{
        position: "absolute",
        left: block.left,
        top: block.top,
        width: block.width,
        height: block.height,
        transform: [{ rotate: `${block.angle}deg` }],
        borderRadius: Math.min(block.height * 0.2, 6),
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.9)",
        backgroundColor: "rgba(255,255,255,0.18)",
      }}
    />
  ));
}
