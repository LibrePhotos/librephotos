import { ScrollView, Text } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useUserSelfDetailsQuery } from "@librephotos/api-client";
import { Card } from "@/components/Card";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useTheme } from "@/theme";
import { AdvancedPreferences } from "./UserPreferences";

export function AdvancedSettingsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const isOnline = useOnlineStatus();
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("settings.advanced")} fallback="/profile/settings" testID="advanced-settings" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 12 }}>
        <Card>
          {!isOnline ? <Text style={{ color: theme.muted, fontSize: 12 }}>{t("settings.savingOffline")}</Text> : null}
          <AdvancedPreferences user={user.data} isOnline={isOnline} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
