import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, serverKeys, useApiClient } from "@librephotos/api-client";
import { CARD_RADIUS } from "@/components/Card";
import { formatBytes } from "@/lib/format";
import { useTheme, type ThemeColors } from "@/theme";

export function storageColor(share: number, theme: ThemeColors): string {
  if (share >= 0.95) return theme.danger;
  if (share >= 0.8) return theme.warning;
  return theme.brand;
}

export function StorageRow({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const storage = useQuery({ queryKey: serverKeys.storageStats(), queryFn: () => endpoints.fetchStorageStats(client), enabled });
  const stats = storage.data;
  if (!stats || stats.total_storage <= 0) return null;
  const share = Math.min(stats.used_storage / stats.total_storage, 1);
  return (
    <View testID="account-storage" style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, padding: 16, gap: 8 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("account.storage")}</Text>
        <Text testID="account-storage-value" style={{ color: theme.muted }}>
          {t("account.storageUsed", { used: formatBytes(stats.used_storage), total: formatBytes(stats.total_storage) })}
        </Text>
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.border, overflow: "hidden" }}>
        <View testID="account-storage-bar" style={{ width: `${share * 100}%`, height: 4, backgroundColor: storageColor(share, theme) }} />
      </View>
    </View>
  );
}
