import { ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import type { PersonGroup } from "@librephotos/api-client";
import { FilterChip } from "@/components/FilterChip";
import { SHARED_WITH_ME, type PeopleFilter } from "./personGroups";

export function PersonGroupChips({
  groups,
  allCount,
  sharedCount,
  value,
  onChange,
}: {
  groups: readonly PersonGroup[];
  allCount: number;
  sharedCount: number;
  value: PeopleFilter;
  onChange: (filter: PeopleFilter) => void;
}) {
  const { t } = useTranslation();
  if (groups.length === 0 && sharedCount === 0) return null;
  return (
    <ScrollView
      testID="people-group-chips"
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="radiogroup"
      accessibilityLabel={t("personGroups.title")}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 6, paddingBottom: 8 }}
    >
      <FilterChip
        testID="people-group-chip-all"
        label={t("personGroups.all")}
        count={allCount}
        selected={value === undefined}
        onPress={() => onChange(undefined)}
      />
      {groups.map((group) => (
        <FilterChip
          key={group.id}
          testID={`people-group-chip-${group.id}`}
          label={group.name}
          count={group.person_count}
          selected={value === group.id}
          onPress={() => onChange(group.id)}
        />
      ))}
      {sharedCount > 0 ? (
        <FilterChip
          testID="people-group-chip-shared"
          label={t("personShare.sharedWithMe")}
          count={sharedCount}
          selected={value === SHARED_WITH_ME}
          onPress={() => onChange(SHARED_WITH_ME)}
        />
      ) : null}
    </ScrollView>
  );
}
