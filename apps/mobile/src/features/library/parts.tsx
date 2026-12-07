import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/theme";

export function LibraryCard({ title, right, children, testID }: { title: string; right?: ReactNode; children: ReactNode; testID: string }) {
  const theme = useTheme();
  return (
    <View testID={testID} style={{ backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16, flexShrink: 1 }}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export function LoadFailed({ isOnline, onRetry, testID }: { isOnline: boolean; onRetry: () => void; testID: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (!isOnline) {
    return (
      <Text testID={testID} style={{ color: theme.muted }}>
        {t("common.offlineHint")}
      </Text>
    );
  }
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Text style={{ color: theme.muted, flex: 1 }}>{t("common.loadFailed")}</Text>
      <SmallButton testID={`${testID}-retry`} label={t("common.retry")} onPress={onRetry} disabled={false} />
    </View>
  );
}

export function ProgressBar({ current, target, testID }: { current: number; target: number; testID?: string }) {
  const theme = useTheme();
  const share = target > 0 ? Math.min(current / target, 1) : 0;
  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: target, now: current }}
      style={{ height: 6, borderRadius: 3, backgroundColor: theme.border, overflow: "hidden" }}
    >
      <View style={{ width: `${share * 100}%`, height: 6, backgroundColor: theme.brand }} />
    </View>
  );
}

export function ActionRow({
  title,
  description,
  label,
  onPress,
  disabled,
  busy = false,
  hint,
  testID,
}: {
  title: string;
  description: string;
  label: string;
  onPress: () => void;
  disabled: boolean;
  busy?: boolean;
  hint?: string;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontWeight: "600" }}>{title}</Text>
        <Text style={{ color: theme.muted, fontSize: 12, marginTop: 2 }}>{description}</Text>
        {hint ? <Text style={{ color: "#d97706", fontSize: 12, marginTop: 2 }}>{hint}</Text> : null}
      </View>
      <SmallButton label={label} onPress={onPress} disabled={disabled} busy={busy} testID={testID} />
    </View>
  );
}

export function SmallButton({
  label,
  onPress,
  disabled,
  busy = false,
  filled = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  busy?: boolean;
  filled?: boolean;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={{
        minWidth: 84,
        alignItems: "center",
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderWidth: 1,
        borderColor: filled ? theme.brand : theme.border,
        backgroundColor: filled ? theme.brand : "transparent",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {busy ? (
        <ActivityIndicator size="small" color={filled ? "#fff" : theme.brand} />
      ) : (
        <Text style={{ color: filled ? "#fff" : theme.brand, fontWeight: "700" }}>{label}</Text>
      )}
    </Pressable>
  );
}
