import { Linking, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useTheme, type ThemeColors } from "@/theme";
import { localizeRelease, whatsNewLanguage, type WhatsNewLanguage, type WhatsNewRelease } from "./releases";

type Item = WhatsNewRelease["highlights"][number];

export function WhatsNewSheet({
  visible,
  releases,
  onClose,
}: {
  visible: boolean;
  releases: readonly WhatsNewRelease[];
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const language = whatsNewLanguage(i18n.language);
  const shown = releases.map((release) => localizeRelease(release, language));
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView testID="whats-new" style={{ flex: 1, backgroundColor: theme.background }} edges={["top", "bottom"]}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12 }}>
          <Text style={{ flex: 1, color: theme.text, fontSize: 20, fontWeight: "700" }}>{t("whatsNew.title")}</Text>
          <Pressable testID="whats-new-close" accessibilityRole="button" onPress={onClose} hitSlop={8}>
            <Text style={{ color: theme.brand, fontWeight: "700" }}>{t("common.close")}</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 16 }}>
          <Text testID="whats-new-web-note" style={{ color: theme.muted, fontSize: 13 }}>
            {t("whatsNew.wholeReleaseNote")}
          </Text>
          {shown.length === 0 ? (
            <Text testID="whats-new-nothing" style={{ color: theme.muted }}>
              {t("whatsNew.nothing")}
            </Text>
          ) : null}
          {shown.map((release) => (
            <View key={release.release} testID={`whats-new-${release.release}`} style={{ backgroundColor: theme.card, borderRadius: 12, padding: 16, gap: 10 }}>
              <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700" }}>{t("whatsNew.release", { version: release.release })}</Text>
              <Text accessibilityLanguage={release.lang} style={{ color: theme.text, fontSize: 17, fontWeight: "700" }}>
                {release.title}
              </Text>
              <Text accessibilityLanguage={release.lang} style={{ color: theme.muted }}>
                {release.summary}
              </Text>
              {release.after_update.length > 0 ? (
                <ItemList heading={t("whatsNew.afterUpdate")} items={release.after_update} lang={release.lang} theme={theme} learnMore={t("whatsNew.learnMore")} />
              ) : null}
              {release.highlights.length > 0 ? (
                <ItemList heading={t("whatsNew.highlights")} items={release.highlights} lang={release.lang} theme={theme} learnMore={t("whatsNew.learnMore")} />
              ) : null}
              <Pressable testID={`whats-new-notes-${release.release}`} accessibilityRole="link" onPress={() => void Linking.openURL(release.url)}>
                <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("whatsNew.releaseNotes")}</Text>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function ItemList({
  heading,
  items,
  lang,
  theme,
  learnMore,
}: {
  heading: string;
  items: readonly Item[];
  lang: WhatsNewLanguage;
  theme: ThemeColors;
  learnMore: string;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase" }}>{heading}</Text>
      {items.map((item) => (
        <View key={item.id} style={{ gap: 2 }}>
          <Text accessibilityLanguage={lang} style={{ color: theme.text, fontWeight: "600" }}>
            {item.title}
          </Text>
          <Text accessibilityLanguage={lang} style={{ color: theme.muted, fontSize: 13 }}>
            {item.body}
          </Text>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(item.learn_more)}>
            <Text style={{ color: theme.brand, fontSize: 13 }}>{learnMore}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
