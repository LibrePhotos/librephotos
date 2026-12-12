import { Pressable, Text, View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { useTheme } from "@/theme";

export function EmptyState({
  icon,
  title,
  body,
  actionLabel,
  onAction,
  testID = "empty-state",
}: {
  icon: IconName;
  title: string;
  body?: string | null;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View testID={testID} style={{ alignItems: "center", paddingHorizontal: 32, paddingTop: 120, gap: 12 }}>
      <View style={{ width: 72, height: 72, borderRadius: 20, backgroundColor: theme.card, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={32} color={theme.muted} />
      </View>
      <Text style={{ color: theme.text, fontSize: 20, fontWeight: "600", textAlign: "center" }}>{title}</Text>
      {body ? <Text style={{ color: theme.muted, fontSize: 14, textAlign: "center" }}>{body}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable
          testID={`${testID}-action`}
          accessibilityRole="button"
          onPress={onAction}
          style={{ marginTop: 4, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, backgroundColor: theme.card }}
        >
          <Text style={{ color: theme.brand, fontWeight: "600" }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
