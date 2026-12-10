import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerChangeEvent } from "@react-native-community/datetimepicker";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { albumKeys, endpoints, useApiClient } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { formatFullDate } from "@/lib/format";
import { useToastStore } from "@/stores/toasts";
import { useResolvedScheme, useTheme } from "@/theme";
import { ModalSheet } from "@/features/viewer/ViewerSheets";
import { ageAt, ageToday, dayKey, dayOf, parseBirthDate } from "./personAge";

export function useSetPersonBirthDate(personId: number) {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const mutation = useMutation({
    mutationFn: (birthDate: string | null) => endpoints.setPersonBirthDate(client, personId, birthDate),
    onSuccess: (person) => {
      queryClient.setQueryData(albumKeys.personRaw(personId), person);
      void queryClient.invalidateQueries({ queryKey: albumKeys.peopleAlbums() });
    },
  });
  const { mutateAsync } = mutation;
  const save = useCallback(
    async (birthDate: string | null) => {
      try {
        await mutateAsync(birthDate);
        pushToast({ level: "info", message: birthDate ? t("person.birthDateSaved") : t("person.birthDateRemoved") });
        return true;
      } catch {
        pushToast({ level: "error", message: t("person.birthDateFailed") });
        return false;
      }
    },
    [mutateAsync, pushToast, t]
  );
  return { save, pending: mutation.isPending };
}

export function PersonBirthDateLine({
  birthDate,
  canEdit,
  locale,
  onEdit,
}: {
  birthDate: string | null | undefined;
  canEdit: boolean;
  locale: string;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (!birthDate && !canEdit) return null;
  const age = birthDate ? ageAt(birthDate, dayOf(new Date())) : null;
  const born = birthDate ? t("person.born", { date: formatFullDate(birthDate, { locale, withTime: false }) }) : null;
  const text = born ? (age ? `${born} · ${ageToday(t, age)}` : born) : t("person.addBirthDate");
  return (
    <Pressable
      testID="person-birth-date"
      onPress={canEdit ? onEdit : undefined}
      disabled={!canEdit}
      accessibilityRole={canEdit ? "button" : "text"}
      hitSlop={8}
      style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
    >
      <Icon name="calendar" size={14} color={birthDate ? theme.muted : theme.brand} />
      <Text testID="person-birth-date-text" style={{ color: birthDate ? theme.muted : theme.brand, fontSize: 13 }}>
        {text}
      </Text>
    </Pressable>
  );
}

function initialDate(birthDate: string | null | undefined): Date {
  const day = birthDate ? parseBirthDate(birthDate) : null;
  return day ? new Date(day.year, day.month - 1, day.day) : new Date();
}

export function PersonBirthDatePicker({
  visible,
  name,
  birthDate,
  locale,
  onSave,
  onCancel,
}: {
  visible: boolean;
  name: string;
  birthDate: string | null | undefined;
  locale: string;
  onSave: (birthDate: string | null) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  if (Platform.OS === "android") {
    return <AndroidBirthDateDialog visible={visible} birthDate={birthDate} onSave={onSave} onCancel={onCancel} />;
  }
  return (
    <ModalSheet visible={visible} title={t("person.birthDateTitle", { name })} onClose={onCancel} testID="person-birth-date-picker">
      <BirthDateBody birthDate={birthDate} locale={locale} onSave={onSave} onCancel={onCancel} />
    </ModalSheet>
  );
}

function AndroidBirthDateDialog({
  visible,
  birthDate,
  onSave,
  onCancel,
}: {
  visible: boolean;
  birthDate: string | null | undefined;
  onSave: (birthDate: string | null) => void;
  onCancel: () => void;
}) {
  const latest = useRef({ birthDate, onSave, onCancel });
  useEffect(() => {
    latest.current = { birthDate, onSave, onCancel };
  });

  useEffect(() => {
    if (!visible) return;
    let open = true;
    DateTimePickerAndroid.open({
      value: initialDate(latest.current.birthDate),
      mode: "date",
      maximumDate: new Date(),
      onDismiss: () => {
        if (open) latest.current.onCancel();
      },
      onValueChange: (_event, day) => {
        if (open) latest.current.onSave(dayKey(day));
      },
    });
    return () => {
      open = false;
    };
  }, [visible]);

  return null;
}

function BirthDateBody({
  birthDate,
  locale,
  onSave,
  onCancel,
}: {
  birthDate: string | null | undefined;
  locale: string;
  onSave: (birthDate: string | null) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const [date, setDate] = useState(() => initialDate(birthDate));
  const onValueChange = (_event: DateTimePickerChangeEvent, picked: Date) => setDate(picked);

  return (
    <>
      <Text testID="person-birth-date-value" style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>
        {formatFullDate(dayKey(date), { locale, withTime: false })}
      </Text>
      <DateTimePicker
        testID="person-birth-date-wheel"
        value={date}
        mode="date"
        display="spinner"
        locale={locale}
        maximumDate={new Date()}
        themeVariant={scheme}
        onValueChange={onValueChange}
      />
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 8 }}>
        {birthDate ? (
          <Pressable testID="person-birth-date-remove" onPress={() => onSave(null)} hitSlop={12} accessibilityRole="button">
            <Text style={{ color: "#dc2626", fontWeight: "600", fontSize: 15 }}>{t("person.removeBirthDate")}</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <View style={{ flexDirection: "row", gap: 20 }}>
          <Pressable testID="person-birth-date-cancel" onPress={onCancel} hitSlop={12} accessibilityRole="button">
            <Text style={{ color: theme.muted, fontWeight: "600", fontSize: 15 }}>{t("common.cancel")}</Text>
          </Pressable>
          <Pressable testID="person-birth-date-save" onPress={() => onSave(dayKey(date))} hitSlop={12} accessibilityRole="button">
            <Text style={{ color: theme.brand, fontWeight: "700", fontSize: 15 }}>{t("common.save")}</Text>
          </Pressable>
        </View>
      </View>
    </>
  );
}
