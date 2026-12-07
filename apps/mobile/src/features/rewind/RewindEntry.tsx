import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useTheme } from "@/theme";
import { rewindSeasonYear, rewindWorthShowing } from "./rewindSeason";
import { openRewind } from "./rewindOpen";
import { useRewindQuery } from "./RewindScreen";

export function RewindEntry({ today = new Date() }: { today?: Date }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const online = useOnlineStatus();
  const year = rewindSeasonYear(today);
  const rewind = useRewindQuery(year);
  if (year === null || !rewindWorthShowing(rewind.data)) return null;

  return (
    <Pressable
      testID="account-rewind-link"
      accessibilityRole="button"
      accessibilityState={{ disabled: !online }}
      disabled={!online}
      onPress={() => openRewind(router, year)}
      style={{
        backgroundColor: theme.card,
        borderRadius: 14,
        padding: 16,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        opacity: online ? 1 : 0.6,
      }}
    >
      <Icon name="sparkle" size={24} color={theme.brand} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("rewind.menu", { year })}</Text>
        <Text style={{ color: theme.muted, fontSize: 13, marginTop: 2 }}>
          {online ? t("rewind.menuHint") : t("common.offlineHint")}
        </Text>
      </View>
      <Icon name="viewAll" size={18} color={theme.muted} />
    </Pressable>
  );
}
