import { Pressable, Text } from "react-native";
import { useTheme } from "@/theme";

export function FilterChip({
  label,
  count,
  selected,
  onPress,
  testID,
}: {
  label: string;
  count: number;
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={`${label}, ${count}`}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 34,
        paddingHorizontal: 12,
        borderRadius: 17,
        borderWidth: 1,
        borderColor: selected ? theme.brand : theme.border,
        backgroundColor: selected ? theme.brand : theme.background,
      }}
    >
      <Text numberOfLines={1} style={{ color: selected ? "#fff" : theme.text, fontSize: 13, fontWeight: "600" }}>
        {label}
      </Text>
      <Text style={{ color: selected ? "#fff" : theme.muted, fontSize: 12, opacity: selected ? 0.8 : 1 }}>{count}</Text>
    </Pressable>
  );
}
