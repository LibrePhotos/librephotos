import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/theme";
import { Chip, LinkButton } from "@/features/viewer/InfoPrimitives";
import { ModalSheet } from "@/features/viewer/ViewerSheets";
import { shiftOf, type ShiftDirection, type ShiftFields } from "./dateShift";

const EMPTY: ShiftFields = { direction: "later", days: "", hours: "", minutes: "" };
const UNITS = ["days", "hours", "minutes"] as const;
const PROBLEM = "#dc2626";

export function ShiftDateSheet({
  visible,
  count,
  onShift,
  onCancel,
}: {
  visible: boolean;
  count: number;
  onShift: (seconds: number) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ModalSheet
      visible={visible}
      title={t("selection.shiftDateTitle", { count })}
      onClose={onCancel}
      testID="selection-shift-date"
    >
      {visible ? <ShiftFieldsForm onShift={onShift} onCancel={onCancel} /> : null}
    </ModalSheet>
  );
}

function ShiftFieldsForm({ onShift, onCancel }: { onShift: (seconds: number) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [fields, setFields] = useState<ShiftFields>(EMPTY);
  const shift = shiftOf(fields);
  const problem =
    shift.kind === "tooFar" ? t("selection.shift.tooFar") : shift.kind === "invalid" ? t("selection.shift.wholeNumbers") : null;
  const direction = (value: ShiftDirection) => (
    <Chip
      testID={`selection-shift-${value}`}
      label={t(`selection.shift.${value}`)}
      active={fields.direction === value}
      onPress={() => setFields((f) => ({ ...f, direction: value }))}
    />
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {direction("earlier")}
        {direction("later")}
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {UNITS.map((unit) => (
          <View key={unit} style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: theme.muted, fontSize: 12 }}>{t(`selection.shift.${unit}`)}</Text>
            <TextInput
              testID={`selection-shift-${unit}`}
              value={fields[unit]}
              onChangeText={(text) => setFields((f) => ({ ...f, [unit]: text }))}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor={theme.muted}
              style={{
                color: theme.text,
                backgroundColor: theme.background,
                borderColor: theme.border,
                borderWidth: 1,
                borderRadius: 8,
                padding: 10,
                fontSize: 15,
              }}
            />
          </View>
        ))}
      </View>
      {problem ? (
        <Text testID="selection-shift-problem" style={{ color: PROBLEM, fontSize: 13 }}>
          {problem}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", gap: 16, justifyContent: "flex-end" }}>
        <LinkButton testID="selection-shift-cancel" label={t("common.cancel")} onPress={onCancel} />
        <LinkButton
          testID="selection-shift-save"
          label={t("selection.shift.apply")}
          disabled={shift.kind !== "shift"}
          onPress={() => {
            if (shift.kind === "shift") onShift(shift.seconds);
          }}
        />
      </View>
    </View>
  );
}
