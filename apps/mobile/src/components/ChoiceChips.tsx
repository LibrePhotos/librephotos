import { Pressable, Text, View } from "react-native";
import { useTheme } from "@/theme";

export type Choice<T extends string | number> = { value: T; label: string };

export function ChoiceChips<T extends string | number>({
  label,
  hint,
  choices,
  selected,
  onSelect,
  disabled = false,
  testID,
}: {
  label: string;
  hint?: string;
  choices: readonly Choice<T>[];
  selected: T | undefined;
  onSelect: (value: T) => void;
  disabled?: boolean;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ paddingVertical: 8 }}>
      <Text style={{ color: theme.text }}>{label}</Text>
      {hint ? <Text style={{ color: theme.muted, fontSize: 12, marginTop: 2 }}>{hint}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
        {choices.map((choice) => {
          const active = choice.value === selected;
          return (
            <Pressable
              key={String(choice.value)}
              testID={`${testID}-${choice.value}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, disabled }}
              disabled={disabled}
              onPress={() => onSelect(choice.value)}
              style={{
                flexGrow: 1,
                alignItems: "center",
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: active ? theme.brand : theme.border,
                backgroundColor: active ? theme.brand : "transparent",
                opacity: disabled ? 0.5 : 1,
              }}
            >
              <Text style={{ color: active ? "#fff" : theme.text, fontWeight: "600" }}>{choice.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
