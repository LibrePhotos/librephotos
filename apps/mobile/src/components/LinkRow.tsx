import type { ReactNode } from "react";
import { Pressable, Share, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { Icon, type IconName } from "@/components/Icon";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";

export function LinkButton({
  icon,
  label,
  testID,
  onPress,
}: {
  icon: IconName;
  label: string;
  testID: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: theme.background }}
    >
      <Icon name={icon} size={18} color={theme.brand} />
      <Text style={{ color: theme.brand, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function LinkRow({
  url,
  caption,
  captionWarning = false,
  testID = "link-row",
  children,
}: {
  url: string;
  caption?: string | null;
  captionWarning?: boolean;
  testID?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const pushToast = useToastStore((s) => s.push);

  const copy = async () => {
    await Clipboard.setStringAsync(url);
    pushToast({ level: "info", message: t("sharing.linkCopied") });
  };

  const share = async () => {
    try {
      await Share.share({ message: url, url });
    } catch {
      pushToast({ level: "error", message: t("sharing.shareLinkFailed") });
    }
  };

  return (
    <View testID={testID} style={{ gap: 6 }}>
      <Text selectable testID={`${testID}-url`} style={{ color: theme.text, fontSize: 13 }} numberOfLines={2}>
        {url}
      </Text>
      {caption ? (
        <Text style={{ color: captionWarning ? "#d97706" : theme.muted, fontSize: 12 }}>{caption}</Text>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <LinkButton icon="copy" label={t("sharing.copyLink")} testID={`${testID}-copy`} onPress={() => void copy()} />
        <LinkButton icon="share" label={t("sharing.shareLink")} testID={`${testID}-share`} onPress={() => void share()} />
        {children}
      </View>
    </View>
  );
}
