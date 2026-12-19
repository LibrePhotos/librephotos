import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerChangeEvent } from "@react-native-community/datetimepicker";
import { Image } from "expo-image";
import {
  mediaHeaders,
  metadataValuesQueryOptions,
  squareThumbnailUrl,
  useApiClient,
  type MetadataValueField,
  type SearchFilters,
} from "@librephotos/api-client";
import type { PersonRow } from "@librephotos/local-db";
import { Icon } from "@/components/Icon";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { formatFullDate } from "@/lib/format";
import { useResolvedScheme, useTheme } from "@/theme";
import {
  activePreset,
  dayDate,
  dayString,
  MEDIA_CHOICES,
  mediaChoice,
  presetRange,
  TAKEN_PRESETS,
  togglePerson,
  withLocation,
  withMediaChoice,
  withRating,
  withTaken,
  withValue,
} from "./searchFilter";

type DayEnd = "after" | "before";

const STAR_ON = "#fbbf24";
const METADATA_FIELDS: readonly MetadataValueField[] = ["make", "camera", "lens"];
const SUGGESTIONS = 12;

export function SearchFilterSheet({
  visible,
  filters,
  people,
  isOnline,
  locale,
  onChange,
  onClose,
}: {
  visible: boolean;
  filters: SearchFilters;
  people: PersonRow[];
  isOnline: boolean;
  locale: string;
  onChange: (filters: SearchFilters) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [picking, setPicking] = useState<DayEnd | null>(null);
  if (!visible && picking !== null) setPicking(null);
  const androidDialog = Platform.OS === "android" && picking !== null;

  const setDay = (end: DayEnd, day: string | undefined) => {
    if (end === "after") onChange(withTaken(filters, day, filters.taken_before));
    else onChange(withTaken(filters, filters.taken_after, day));
  };

  return (
    <>
      <Modal visible={visible && !androidDialog} transparent animationType="slide" onRequestClose={onClose}>
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable
            testID="search-filter-backdrop"
            onPress={onClose}
            style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.5)" }]}
          />
          <View
            testID="search-filter-sheet"
            style={{
              backgroundColor: theme.background,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              paddingHorizontal: 20,
              paddingTop: 10,
              paddingBottom: insets.bottom + 16,
              maxHeight: "88%",
              gap: 12,
            }}
          >
            <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: theme.border }} />
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: "700" }}>{t("search.filters.title")}</Text>
            {picking !== null && Platform.OS !== "android" ? (
              <IosDayPicker
                end={picking}
                filters={filters}
                locale={locale}
                onDone={(day) => {
                  setDay(picking, day);
                  setPicking(null);
                }}
                onCancel={() => setPicking(null)}
              />
            ) : (
              <FilterBody
                filters={filters}
                people={people}
                isOnline={isOnline}
                visible={visible}
                locale={locale}
                onChange={onChange}
                onPickDay={setPicking}
              />
            )}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                testID="search-filter-reset"
                accessibilityRole="button"
                onPress={() => onChange({})}
                style={{ flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center", backgroundColor: theme.card }}
              >
                <Text style={{ color: theme.text, fontWeight: "600" }}>{t("search.filters.reset")}</Text>
              </Pressable>
              <Pressable
                testID="search-filter-done"
                accessibilityRole="button"
                onPress={onClose}
                style={{ flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center", backgroundColor: theme.brand }}
              >
                <Text style={{ color: "#fff", fontWeight: "600" }}>{t("search.filters.done")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      {androidDialog ? (
        <AndroidDayDialog
          end={picking}
          filters={filters}
          clearLabel={t("search.filters.anyDay")}
          onPick={(day) => {
            setDay(picking, day);
            setPicking(null);
          }}
          onCancel={() => setPicking(null)}
        />
      ) : null}
    </>
  );
}

function FilterBody({
  filters,
  people,
  isOnline,
  visible,
  locale,
  onChange,
  onPickDay,
}: {
  filters: SearchFilters;
  people: PersonRow[];
  isOnline: boolean;
  visible: boolean;
  locale: string;
  onChange: (filters: SearchFilters) => void;
  onPickDay: (end: DayEnd) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const today = useMemo(() => new Date(), []);
  const preset = activePreset(filters, today);
  const media = mediaChoice(filters);
  const named = useMemo(() => people.filter((person) => person.name), [people]);

  return (
    <ScrollView testID="search-filter-body" contentContainerStyle={{ gap: 16, paddingBottom: 4 }}>
      <Section title={t("search.filters.media")}>
        <ChoiceRow>
          {MEDIA_CHOICES.map((choice) => (
            <Choice
              key={choice}
              testID={`search-filter-media-${choice}`}
              label={t(`search.filters.mediaChoice.${choice}`)}
              selected={media === choice}
              disabled={choice === "raw" && !isOnline}
              onPress={() => onChange(withMediaChoice(filters, choice))}
            />
          ))}
        </ChoiceRow>
      </Section>

      <Section title={t("search.filters.taken")}>
        <ChoiceRow>
          {TAKEN_PRESETS.map((id) => (
            <Choice
              key={id}
              testID={`search-filter-taken-${id}`}
              label={t(`search.filters.preset.${id}`)}
              selected={preset === id}
              onPress={() => {
                const range = presetRange(id, today);
                onChange(preset === id ? withTaken(filters, undefined, undefined) : withTaken(filters, range.after, range.before));
              }}
            />
          ))}
        </ChoiceRow>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <DayButton testID="search-filter-after" label={t("search.filters.from")} day={filters.taken_after} locale={locale} onPress={() => onPickDay("after")} />
          <DayButton testID="search-filter-before" label={t("search.filters.to")} day={filters.taken_before} locale={locale} onPress={() => onPickDay("before")} />
        </View>
      </Section>

      <Section title={t("search.filters.people")} offline={!isOnline}>
        {named.length === 0 ? (
          <Text style={{ color: theme.muted, fontSize: 13 }}>{t("search.filters.noPeople")}</Text>
        ) : (
          <PeoplePicker people={named} selected={filters.person ?? []} disabled={!isOnline} onToggle={(id) => onChange(togglePerson(filters, id))} />
        )}
      </Section>

      <Section title={t("search.filters.rating")} offline={!isOnline}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {[1, 2, 3, 4, 5].map((n) => {
            const on = filters.rating_min !== undefined && n <= filters.rating_min;
            return (
              <Pressable
                key={n}
                testID={`search-filter-rating-${n}`}
                accessibilityRole="button"
                accessibilityLabel={t("search.filters.ratingAtLeast", { count: n })}
                accessibilityState={{ selected: filters.rating_min === n, disabled: !isOnline }}
                disabled={!isOnline}
                onPress={() => onChange(withRating(filters, n))}
                style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name={on ? "star" : "starOutline"} size={26} color={on ? STAR_ON : theme.muted} />
              </Pressable>
            );
          })}
          {filters.rating_min !== undefined ? (
            <Text style={{ color: theme.muted, fontSize: 13, marginLeft: 6 }}>{t("search.filters.ratingAtLeast", { count: filters.rating_min })}</Text>
          ) : null}
        </View>
      </Section>

      <Section title={t("search.filters.camera")} offline={!isOnline}>
        {METADATA_FIELDS.map((field) => (
          <MetadataValues
            key={field}
            field={field}
            value={filters[field]}
            enabled={visible && isOnline}
            onPick={(value) => onChange(withValue(filters, field, value))}
          />
        ))}
      </Section>

      <Section title={t("search.filters.location")} offline={!isOnline}>
        <ChoiceRow>
          {(["any", "with", "without"] as const).map((choice) => {
            const current = filters.has_location === undefined ? "any" : filters.has_location ? "with" : "without";
            return (
              <Choice
                key={choice}
                testID={`search-filter-location-${choice}`}
                label={t(`search.filters.locationChoice.${choice}`)}
                selected={current === choice}
                disabled={!isOnline}
                onPress={() => onChange(withLocation(filters, choice === "any" ? undefined : choice === "with"))}
              />
            );
          })}
        </ChoiceRow>
      </Section>
    </ScrollView>
  );
}

function Section({ title, offline = false, children }: { title: string; offline?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>{title}</Text>
        {offline ? <Text style={{ color: theme.muted, fontSize: 12 }}>{t("offline.needsConnection")}</Text> : null}
      </View>
      <View style={{ gap: 8, opacity: offline ? 0.45 : 1 }}>{children}</View>
    </View>
  );
}

function ChoiceRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>;
}

function Choice({
  label,
  selected,
  disabled = false,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 36,
        justifyContent: "center",
        paddingHorizontal: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: selected ? theme.brand : theme.border,
        backgroundColor: selected ? theme.brand : theme.card,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text numberOfLines={1} style={{ color: selected ? "#fff" : theme.text, fontSize: 14, maxWidth: 220 }}>
        {label}
      </Text>
    </Pressable>
  );
}

function DayButton({
  label,
  day,
  locale,
  onPress,
  testID,
}: {
  label: string;
  day: string | undefined;
  locale: string;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={{ flex: 1, padding: 10, borderRadius: 12, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }}
    >
      <Text style={{ color: theme.muted, fontSize: 12 }}>{label}</Text>
      <Text numberOfLines={1} style={{ color: day ? theme.text : theme.muted, fontSize: 14, fontWeight: "600" }}>
        {day ? formatFullDate(dayDate(day), { locale, withTime: false }) : t("search.filters.anyDay")}
      </Text>
    </Pressable>
  );
}

function PeoplePicker({
  people,
  selected,
  disabled,
  onToggle,
}: {
  people: PersonRow[];
  selected: readonly number[];
  disabled: boolean;
  onToggle: (id: number) => void;
}) {
  const theme = useTheme();
  const token = useAccessToken();
  const base = serverAddress();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
      {people.map((person) => {
        const on = selected.includes(person.id);
        return (
          <Pressable
            key={person.id}
            testID={`search-filter-person-${person.id}`}
            accessibilityRole="button"
            accessibilityLabel={person.name ?? ""}
            accessibilityState={{ selected: on, disabled }}
            disabled={disabled}
            onPress={() => onToggle(person.id)}
            style={{ alignItems: "center", width: 64 }}
          >
            <View style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 3, borderColor: on ? theme.brand : "transparent", overflow: "hidden", backgroundColor: theme.card }}>
              {person.cover_photo_hash ? (
                <Image
                  style={{ width: "100%", height: "100%" }}
                  source={{ uri: squareThumbnailUrl(base, person.cover_photo_hash), headers }}
                  contentFit="cover"
                  cachePolicy="disk"
                />
              ) : null}
            </View>
            <Text numberOfLines={1} style={{ color: on ? theme.brand : theme.text, fontSize: 12, marginTop: 4, fontWeight: on ? "700" : "400" }}>
              {person.name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function MetadataValues({
  field,
  value,
  enabled,
  onPick,
}: {
  field: MetadataValueField;
  value: string | undefined;
  enabled: boolean;
  onPick: (value: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const { data, isLoading } = useQuery({ ...metadataValuesQueryOptions(client, field), enabled });
  const values = useMemo(() => {
    const top = (data ?? []).slice(0, SUGGESTIONS).map((entry) => entry.value);
    return value !== undefined && !top.includes(value) ? [value, ...top] : top;
  }, [data, value]);

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: theme.muted, fontSize: 12 }}>{t(`search.filters.field.${field}`)}</Text>
      {values.length === 0 ? (
        <Text style={{ color: theme.muted, fontSize: 13 }}>{isLoading && enabled ? t("search.searching") : t("search.filters.noValues")}</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {values.map((entry) => (
            <Choice
              key={entry}
              testID={`search-filter-${field}-${entry}`}
              label={entry}
              selected={value === entry}
              disabled={!enabled}
              onPress={() => onPick(entry)}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function initialDay(end: DayEnd, filters: SearchFilters): Date {
  const day = end === "after" ? filters.taken_after : filters.taken_before;
  return day ? dayDate(day) : new Date();
}

function IosDayPicker({
  end,
  filters,
  locale,
  onDone,
  onCancel,
}: {
  end: DayEnd;
  filters: SearchFilters;
  locale: string;
  onDone: (day: string | undefined) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const [date, setDate] = useState(() => initialDay(end, filters));
  const bound = end === "after" ? filters.taken_before : filters.taken_after;

  return (
    <View testID="search-filter-day-picker" style={{ gap: 8 }}>
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>
        {end === "after" ? t("search.filters.from") : t("search.filters.to")}
      </Text>
      <DateTimePicker
        testID="search-filter-day-wheel"
        value={date}
        mode="date"
        display="spinner"
        locale={locale}
        themeVariant={scheme}
        minimumDate={end === "before" && bound ? dayDate(bound) : undefined}
        maximumDate={end === "after" && bound ? dayDate(bound) : undefined}
        onValueChange={(_event: DateTimePickerChangeEvent, picked: Date) => setDate(picked)}
      />
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 20 }}>
        <Pressable testID="search-filter-day-clear" accessibilityRole="button" hitSlop={12} onPress={() => onDone(undefined)}>
          <Text style={{ color: theme.muted, fontWeight: "600", fontSize: 15 }}>{t("search.filters.anyDay")}</Text>
        </Pressable>
        <Pressable testID="search-filter-day-cancel" accessibilityRole="button" hitSlop={12} onPress={onCancel}>
          <Text style={{ color: theme.muted, fontWeight: "600", fontSize: 15 }}>{t("common.cancel")}</Text>
        </Pressable>
        <Pressable testID="search-filter-day-done" accessibilityRole="button" hitSlop={12} onPress={() => onDone(dayString(date))}>
          <Text style={{ color: theme.brand, fontWeight: "700", fontSize: 15 }}>{t("search.filters.done")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function AndroidDayDialog({
  end,
  filters,
  clearLabel,
  onPick,
  onCancel,
}: {
  end: DayEnd;
  filters: SearchFilters;
  clearLabel: string;
  onPick: (day: string | undefined) => void;
  onCancel: () => void;
}) {
  const latest = useRef({ end, filters, clearLabel, onPick, onCancel });
  useEffect(() => {
    latest.current = { end, filters, clearLabel, onPick, onCancel };
  });

  useEffect(() => {
    let open = true;
    const current = latest.current;
    const bound = current.end === "after" ? current.filters.taken_before : current.filters.taken_after;
    DateTimePickerAndroid.open({
      value: initialDay(current.end, current.filters),
      mode: "date",
      neutralButton: { label: current.clearLabel },
      minimumDate: current.end === "before" && bound ? dayDate(bound) : undefined,
      maximumDate: current.end === "after" && bound ? dayDate(bound) : undefined,
      onDismiss: () => {
        if (open) latest.current.onCancel();
      },
      onNeutralButtonPress: () => {
        if (open) latest.current.onPick(undefined);
      },
      onValueChange: (_event, day) => {
        if (open) latest.current.onPick(dayString(day));
      },
    });
    return () => {
      open = false;
    };
  }, []);

  return null;
}
