import { Pressable, ScrollView, Text } from "react-native";
import { useTranslation } from "react-i18next";
import type { AlbumCollection } from "@librephotos/api-client";
import { useTheme } from "@/theme";
import { NOT_IN_A_COLLECTION, type CollectionCounts, type CollectionFilter } from "./albumCollections";

function Chip({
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
      <Chip
        testID="album-collection-chip-all"
        label={t("albumCollections.all")}
        count={counts.all}
        selected={value === undefined}
        onPress={() => onChange(undefined)}
      />
      {collections.map((collection) => (
        <Chip
          key={collection.id}
          testID={`album-collection-chip-${collection.id}`}
          label={collection.name}
          count={counts.byCollection.get(collection.id) ?? 0}
          selected={value === collection.id}
          onPress={() => onChange(collection.id)}
        />
      ))}
      <Chip
        testID="album-collection-chip-none"
        label={t("albumCollections.notInAny")}
        count={counts.none}
        selected={value === NOT_IN_A_COLLECTION}
        onPress={() => onChange(NOT_IN_A_COLLECTION)}
      />
    </ScrollView>
  );
}
