import { ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import type { AlbumCollection } from "@librephotos/api-client";
import { FilterChip } from "@/components/FilterChip";
import { NOT_IN_A_COLLECTION, type CollectionCounts, type CollectionFilter } from "./albumCollections";

export function CollectionChips({
  collections,
  counts,
  value,
  onChange,
}: {
  collections: readonly AlbumCollection[];
  counts: CollectionCounts;
  value: CollectionFilter;
  onChange: (filter: CollectionFilter) => void;
}) {
  const { t } = useTranslation();
  if (collections.length === 0) return null;
  return (
    <ScrollView
      testID="album-collection-chips"
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="radiogroup"
      accessibilityLabel={t("albumCollections.title")}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 4, paddingBottom: 12 }}
    >
      <FilterChip
        testID="album-collection-chip-all"
        label={t("albumCollections.all")}
        count={counts.all}
        selected={value === undefined}
        onPress={() => onChange(undefined)}
      />
      {collections.map((collection) => (
        <FilterChip
          key={collection.id}
          testID={`album-collection-chip-${collection.id}`}
          label={collection.name}
          count={counts.byCollection.get(collection.id) ?? 0}
          selected={value === collection.id}
          onPress={() => onChange(collection.id)}
        />
      ))}
      <FilterChip
        testID="album-collection-chip-none"
        label={t("albumCollections.notInAny")}
        count={counts.none}
        selected={value === NOT_IN_A_COLLECTION}
        onPress={() => onChange(NOT_IN_A_COLLECTION)}
      />
    </ScrollView>
  );
}
