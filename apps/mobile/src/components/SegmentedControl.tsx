import { Pressable, Text, View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { useTheme } from "@/theme";

export type Segment<T extends string | number> = { value: T; label: string; icon?: IconName };

export function SegmentedControl<T extends string | number>({
  segments,
  selected,
  onSelect,
  disabled = false,
  testID,
}: {
  segments: readonly Segment<T>[];
  selected: T | undefined;
  onSelect: (value: T) => void;
  disabled?: boolean;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      style={{ flexDirection: "row", backgroundColor: theme.background, borderRadius: 10, padding: 3, opacity: disabled ? 0.5 : 1 }}
    >
      {segments.map((segment) => {
        const active = segment.value === selected;
        const color = active ? "#ffffff" : theme.text;
        return (
          <Pressable
            key={String(segment.value)}
            testID={`${testID}-${segment.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => onSelect(segment.value)}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              minHeight: 40,
              paddingHorizontal: 4,
              borderRadius: 8,
              backgroundColor: active ? theme.brand : "transparent",
            }}
          >
            {segment.icon ? <Icon name={segment.icon} size={16} color={color} /> : null}
            <Text numberOfLines={1} style={{ color, fontWeight: "600", fontSize: 14 }}>
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
