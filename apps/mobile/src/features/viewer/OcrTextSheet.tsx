import { Pressable, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/theme";
import { LinkButton } from "./InfoPrimitives";
import { ModalSheet } from "./ViewerSheets";

export function OcrTextSheet({
  visible,
  text,
  onCopy,
  onClose,
}: {
  visible: boolean;
  text: string;
  onCopy: (text: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <ModalSheet visible={visible} title={t("viewer.liveTextAll")} onClose={onClose} testID="viewer-ocr-sheet">
      <ScrollView style={{ maxHeight: 360 }}>
        <Text testID="viewer-ocr-text" selectable style={{ color: theme.text, fontSize: 15, lineHeight: 22 }}>
          {text}
        </Text>
      </ScrollView>
      <LinkButton
        testID="viewer-ocr-copy-all"
        label={t("viewer.liveTextCopyAll")}
        onPress={() => {
          onCopy(text);
          onClose();
        }}
      />
    </ModalSheet>
  );
}

export function LiveTextBar({ top, onShowAll }: { top: number; onShowAll: () => void }) {
  const { t } = useTranslation();
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top, left: 0, right: 0, alignItems: "center" }}>
      <Pressable
        testID="viewer-ocr-show-all"
        onPress={onShowAll}
        accessibilityRole="button"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          minHeight: 36,
          paddingHorizontal: 14,
          borderRadius: 18,
          backgroundColor: "rgba(0,0,0,0.6)",
        }}
      >
        <Icon name="liveText" size={16} color="#ffffff" />
        <Text style={{ color: "#ffffff", fontSize: 13, fontWeight: "600" }}>{t("viewer.liveTextHint")}</Text>
      </Pressable>
    </View>
  );
}
