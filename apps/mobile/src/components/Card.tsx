import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useTheme } from "@/theme";

export function Card({ title, right, children, testID }: { title?: string; right?: ReactNode; children: ReactNode; testID?: string }) {
  const theme = useTheme();
  return (
    <View testID={testID} style={{ backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 }}>
      {title ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16, flexShrink: 1 }}>{title}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function ValueRow({ label, value, testID, valueTestID }: { label: string; value: string; testID?: string; valueTestID?: string }) {
  const theme = useTheme();
  return (
    <View testID={testID} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, minHeight: 32 }}>
      <Text style={{ color: theme.text, flexShrink: 1 }} numberOfLines={1}>
        {label}
      </Text>
      <Text testID={valueTestID} style={{ color: theme.muted }}>
        {value}
      </Text>
    </View>
  );
}
