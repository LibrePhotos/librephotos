import { Switch } from "react-native";
import { useTheme } from "@/theme";

export function Toggle({
  value,
  onValueChange,
  disabled,
  testID,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Switch
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      value={value}
      disabled={disabled}
      onValueChange={onValueChange}
      trackColor={{ true: theme.brand, false: theme.border }}
      thumbColor="#ffffff"
      ios_backgroundColor={theme.border}
    />
  );
}
