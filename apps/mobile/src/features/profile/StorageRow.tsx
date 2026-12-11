import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, serverKeys, useApiClient } from "@librephotos/api-client";
import { formatBytes } from "@/lib/format";
import { useTheme } from "@/theme";

export function StorageRow({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const storage = useQuery({ queryKey: serverKeys.storageStats(), queryFn: () => endpoints.fetchStorageStats(client), enabled });
  const stats = storage.data;
  if (!stats || stats.total_storage <= 0) return null;
  const share = Math.min(stats.used_storage / stats.total_storage, 1);
  return (
    <View testID="account-storage" style={{ backgroundColor: theme.card, borderRadius: 14, padding: 16, gap: 8 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("account.storage")}</Text>
        <Text testID="account-storage-value" style={{ color: theme.muted }}>
          {t("account.storageUsed", { used: formatBytes(stats.used_storage), total: formatBytes(stats.total_storage) })}
        </Text>
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.border, overflow: "hidden" }}>
        <View style={{ width: `${share * 100}%`, height: 4, backgroundColor: share > 0.9 ? "#dc2626" : theme.brand }} />
      </View>
    </View>
  );
}
