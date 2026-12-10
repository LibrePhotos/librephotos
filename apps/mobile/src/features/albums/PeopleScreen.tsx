import { useMemo, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { mediaHeaders, squareThumbnailUrl } from "@librephotos/api-client";
import { useReactiveQuery } from "@/db/provider";
import { people, type PersonRow } from "@librephotos/local-db";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { TextPromptModal } from "@/components/TextPromptModal";
import { useMutations } from "@/mutations/useMutations";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useSheetSwap } from "@/hooks/use-sheet-swap";
import { serverAddress } from "@/lib/apiClient";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useFacesReviewCount } from "@/features/faces/useFaceList";
import { useTheme } from "@/theme";
import { DEFAULT_PEOPLE_SORT, PEOPLE_SORTS, sortPeople, type PeopleSort } from "./peopleSort";
import { confirmPersonDelete, confirmPersonMerge, mergeTargetOptions, type PersonTarget } from "./personDialogs";
import { usePersonActions } from "./usePersonActions";

const SORT_LABEL_KEYS: Record<PeopleSort, string> = {
  name_asc: "peopleSort.name_asc",
  name_desc: "peopleSort.name_desc",
  faces_desc: "peopleSort.faces_desc",
  faces_asc: "peopleSort.faces_asc",
};

type Sheet = "menu" | "rename" | "merge" | "sort" | null;

export function PeopleScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();
  const isOnline = useOnlineStatus();
  const mutations = useMutations();
  const swapSheet = useSheetSwap();
  const { width } = useWindowDimensions();
  const size = useMemo(() => Math.floor((width - 64) / 3), [width]);
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const { data: persons, loading } = useReactiveQuery(["people"], (db) => people(db), [] as PersonRow[], { tables: ["person"] });
  const [sort, setSort] = useState<PeopleSort>(DEFAULT_PEOPLE_SORT);
  const sorted = useMemo(() => sortPeople(persons, sort), [persons, sort]);
  const reviewCount = useFacesReviewCount(isOnline);

  const [target, setTarget] = useState<PersonRow | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const actions = usePersonActions(target?.id ?? 0);
  const targetName = target?.name ?? t("faces.unknown");

  const fromMenu = (next: Sheet | (() => void)) => () => {
    setSheet(null);
    swapSheet(() => (typeof next === "function" ? next() : setSheet(next)));
  };

  const confirmDelete = () => confirmPersonDelete(t, targetName, () => void actions.deletePerson(targetName));
  const confirmMerge = (into: PersonTarget) =>
    confirmPersonMerge(t, { name: targetName, faceCount: target?.face_count ?? null }, into, () => void actions.mergeInto(into));

  const offlineHint = isOnline ? undefined : t("offline.needsConnection");
  const menu: SheetOption[] = [
    { key: "rename", testID: "people-action-rename", icon: "edit", label: t("mutations.rename"), onPress: fromMenu("rename") },
    {
      key: "merge",
      testID: "people-action-merge",
      icon: "merge",
      label: t("person.mergeInto"),
      onPress: fromMenu("merge"),
      disabled: !isOnline,
      hint: offlineHint,
    },
    {
      key: "delete",
      testID: "people-action-delete",
      icon: "trash",
      label: t("person.delete"),
      destructive: true,
      onPress: fromMenu(confirmDelete),
      disabled: !isOnline,
      hint: offlineHint,
    },
  ];
  const mergeTargets = mergeTargetOptions(
    t,
    persons.filter((p) => p.id !== target?.id),
    (into) => {
      setSheet(null);
      confirmMerge(into);
    }
  );
  const sortOptions: SheetOption[] = PEOPLE_SORTS.map((key) => ({
    key,
    testID: `people-sort-${key}`,
    label: t(SORT_LABEL_KEYS[key]),
    selected: key === sort,
    onPress: () => {
      setSheet(null);
      setSort(key);
    },
  }));

  const headerButtons = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Pressable
        testID="people-review-faces"
        accessibilityRole="button"
        accessibilityLabel={t("person.reviewFaces")}
        onPress={() => router.push("/profile/faces")}
        hitSlop={8}
        style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name="faces" size={22} color={theme.text} />
        {reviewCount ? (
          <View
            testID="people-review-count"
            style={{ position: "absolute", top: 2, right: 0, backgroundColor: theme.brand, borderRadius: 8, minWidth: 16, paddingHorizontal: 4, alignItems: "center" }}
          >
            <Text style={{ color: "#fff", fontSize: 10, fontWeight: "700" }}>{reviewCount > 99 ? "99+" : reviewCount}</Text>
          </View>
        ) : null}
      </Pressable>
      <Pressable
        testID="people-sort-button"
        accessibilityRole="button"
        accessibilityLabel={`${t("peopleSort.button")}: ${t(SORT_LABEL_KEYS[sort])}`}
        onPress={() => setSheet("sort")}
        hitSlop={8}
        style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name="sort" size={22} color={sort === DEFAULT_PEOPLE_SORT ? theme.text : theme.brand} />
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("explore.people")} fallback="/albums" right={headerButtons} />
      <FlashList
        testID="people-list"
        data={sorted}
        numColumns={3}
        keyExtractor={(p) => String(p.id)}
        contentContainerStyle={{ padding: 12 }}
        ListEmptyComponent={
          loading ? null : (
            <View testID="people-empty" style={{ padding: 32, alignItems: "center" }}>
              <Text style={{ color: theme.muted }}>{t("explore.noPeople")}</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            testID={`person-${item.id}`}
            onPress={() => router.push(`/albums/people/${item.id}`)}
            onLongPress={() => {
              setTarget(item);
              setSheet("menu");
            }}
            delayLongPress={250}
            style={{ width: size, alignItems: "center", margin: 6 }}
          >
            <Image
              testID={`person-cover-${item.id}`}
              style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.card }}
              source={item.cover_photo_hash ? { uri: squareThumbnailUrl(base, item.cover_photo_hash), headers } : undefined}
              contentFit="cover"
              cachePolicy="disk"
            />
            <Text numberOfLines={1} style={{ color: theme.text, marginTop: 6, fontSize: 12 }}>
              {item.name ?? t("faces.unknown")}
            </Text>
          </Pressable>
        )}
      />
      <OptionSheet visible={sheet === "menu"} title={targetName} options={menu} onClose={() => setSheet(null)} testID="people-menu" />
      <OptionSheet
        visible={sheet === "merge"}
        title={t("person.mergeIntoTitle", { name: targetName })}
        options={mergeTargets}
        onClose={() => setSheet(null)}
        testID="people-merge-sheet"
      />
      <OptionSheet
        visible={sheet === "sort"}
        title={t("peopleSort.title")}
        options={sortOptions}
        onClose={() => setSheet(null)}
        testID="people-sort-sheet"
      />
      <TextPromptModal
        visible={sheet === "rename"}
        title={t("mutations.renamePerson")}
        placeholder={t("mutations.personName")}
        initialValue={target?.name ?? ""}
        submitLabel={t("mutations.rename")}
        testID="person-rename-prompt"
        onSubmit={(value) => {
          const renamed = target;
          setSheet(null);
          if (renamed && value && value !== renamed.name) void mutations.renamePerson(renamed.id, value);
        }}
        onCancel={() => setSheet(null)}
      />
    </SafeAreaView>
  );
}
