import { ScrollView, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { SearchFilters, SearchSort } from "@librephotos/api-client";
import type { PersonRow } from "@librephotos/local-db";
import { Icon, type IconName } from "@/components/Icon";
import { OptionSheet } from "@/components/OptionSheet";
import { formatFullDate } from "@/lib/format";
import { useTheme } from "@/theme";
import { countFilters, dayDate, filterChips, OFFLINE_SORTS, type FilterChip } from "./searchFilter";

function dayLabel(day: string | undefined, locale: string): string {
  return day ? formatFullDate(dayDate(day), { locale, withTime: false }) : "";
}

function chipLabel(chip: FilterChip, filters: SearchFilters, names: Map<number, string>, locale: string, t: TFunction): string {
  switch (chip.kind) {
    case "similar":
      return t("search.similarChip");
    case "person":
      return names.get(Number(chip.value)) ?? t("faces.unknown");
    case "rating":
      return t("search.filters.ratingAtLeast", { count: Number(chip.value) });
    case "taken": {
      const after = dayLabel(filters.taken_after, locale);
      const before = dayLabel(filters.taken_before, locale);
      if (after && before) return `${after} – ${before}`;
      return after ? t("search.filters.sinceDay", { day: after }) : t("search.filters.untilDay", { day: before });
    }
    case "location":
      return t(chip.value === "with" ? "search.filters.locationChoice.with" : "search.filters.locationChoice.without");
    case "media":
      return t(`search.filters.mediaChoice.${filters.file_type ?? "all"}`);
    default:
      return chip.value ?? "";
  }
}

export function SearchFilterBar({
  filters,
  people,
  locale,
  sort,
  showSort,
  onOpenFilters,
  onOpenSort,
  onChange,
}: {
  filters: SearchFilters;
  people: PersonRow[];
  locale: string;
  sort: SearchSort;
  showSort: boolean;
  onOpenFilters: () => void;
  onOpenSort: () => void;
  onChange: (filters: SearchFilters) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const count = countFilters(filters);
  const names = new Map(people.flatMap((person) => (person.name ? [[person.id, person.name] as const] : [])));
  const chips = filterChips(filters);

  return (
    <View testID="search-filter-bar" style={{ flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingBottom: 8, gap: 8 }}>
      <BarButton
        testID="search-filters-open"
        icon="filter"
        label={count > 0 ? t("search.filters.buttonCount", { count }) : t("search.filters.button")}
        active={count > 0}
        onPress={onOpenFilters}
      />
      {showSort ? (
        <BarButton
          testID="search-sort-open"
          icon="sort"
          label={t(`search.sort.${sort}`)}
          active={false}
          onPress={onOpenSort}
        />
      ) : null}
      <ScrollView
        testID="search-filter-chips"
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingRight: 12, gap: 8, alignItems: "center" }}
      >
        {chips.map((chip) => (
          <View
            key={chip.key}
            testID={`search-chip-${chip.key}`}
            style={{
              flexDirection: "row",
              alignItems: "center",
              minHeight: 36,
              paddingLeft: 12,
              borderRadius: 18,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.brand,
            }}
          >
            {chip.kind === "similar" ? <Icon name="similar" size={14} color={theme.brand} /> : null}
            <Text numberOfLines={1} style={{ color: theme.text, fontSize: 13, maxWidth: 140, marginLeft: chip.kind === "similar" ? 4 : 0 }}>
              {chipLabel(chip, filters, names, locale, t)}
            </Text>
            <Pressable
              testID={`search-chip-${chip.key}-remove`}
              accessibilityRole="button"
              accessibilityLabel={t("search.filters.remove", { name: chipLabel(chip, filters, names, locale, t) })}
              hitSlop={8}
              onPress={() => onChange(chip.remove(filters))}
              style={{ paddingHorizontal: 8, minHeight: 36, justifyContent: "center" }}
            >
              <Icon name="close" size={14} color={theme.muted} />
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function BarButton({
  icon,
  label,
  active,
  onPress,
  testID,
}: {
  icon: IconName;
  label: string;
  active: boolean;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 36,
        paddingHorizontal: 12,
        borderRadius: 18,
        backgroundColor: active ? theme.brand : theme.card,
        borderWidth: 1,
        borderColor: active ? theme.brand : theme.border,
      }}
    >
      <Icon name={icon} size={16} color={active ? "#fff" : theme.text} />
      <Text style={{ color: active ? "#fff" : theme.text, fontSize: 13, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function SearchSortSheet({
  visible,
  sort,
  options,
  isOnline,
  onPick,
  onClose,
}: {
  visible: boolean;
  sort: SearchSort;
  options: readonly SearchSort[];
  isOnline: boolean;
  onPick: (sort: SearchSort) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <OptionSheet
      visible={visible}
      title={t("search.sort.title")}
      testID="search-sort-sheet"
      onClose={onClose}
      options={options.map((option) => {
        const disabled = !isOnline && !OFFLINE_SORTS.has(option);
        return {
          key: option,
          label: t(`search.sort.${option}`),
          selected: option === sort,
          disabled,
          hint: disabled ? t("offline.needsConnection") : undefined,
          onPress: () => {
            onPick(option);
            onClose();
          },
        };
      })}
    />
  );
}
