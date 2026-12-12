import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon } from "./Icon";
import { Toggle } from "./Toggle";
import { useTheme } from "@/theme";

export function NavRow({
  label,
  value,
  onPress,
  disabled = false,
  testID,
  valueTestID,
  left,
}: {
  label: string;
  value?: string | null;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
  valueTestID?: string;
  left?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: theme.border }}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, opacity: disabled ? 0.5 : 1 }}
    >
      {left}
      <Text style={{ color: theme.text, flex: 1 }} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text testID={valueTestID} style={{ color: theme.muted }} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      <Icon name="viewAll" size={18} color={theme.muted} />
    </Pressable>
  );
}

export function ToggleRow({
  label,
  value,
  onChange,
  disabled = false,
  testID,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}>
      <Text style={{ color: theme.text, flex: 1 }}>{label}</Text>
      <Toggle testID={testID} value={value} disabled={disabled} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

export function FieldLabel({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={{ color: theme.muted, fontSize: 13, marginTop: 4, marginBottom: 6 }}>{children}</Text>;
}
