import { useCallback, useMemo, useState } from "react";
import { Alert, Modal, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import {
  mediaHeaders,
  Photoset,
  squareThumbnailUrl,
  useDateAlbumPhotoChunksQuery,
  usePersonQuery,
} from "@librephotos/api-client";
import { MirrorGrid, type GridItem } from "@/components/MirrorGrid";
import { OnlinePhotoGrid } from "@/components/OnlinePhotoGrid";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Skeleton } from "@/components/Skeleton";
import { TextPromptModal } from "@/components/TextPromptModal";
import { Icon } from "@/components/Icon";
import { useReactiveQuery } from "@/db/provider";
import { people, personById, type PersonRow } from "@librephotos/local-db";
import { useGridSelection, type GridExtraAction } from "@/features/selection/useGridSelection";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useSheetSwap } from "@/hooks/use-sheet-swap";
import { serverAddress } from "@/lib/apiClient";
import { goBackOr } from "@/lib/navigation";
import { pigPhotoToItem } from "@/lib/pigPhoto";
import { useMutations } from "@/mutations/useMutations";
import { useTheme } from "@/theme";
import { usePersonActions } from "./usePersonActions";
import { PersonBirthDateLine, PersonBirthDatePicker, useSetPersonBirthDate } from "./PersonBirthDate";
import { PersonGroupsSheet } from "./PersonGroupsSheet";
import { PersonShareReviewBanner } from "./PersonShareReview";
import { SharePersonSheet } from "./SharePersonSheet";
import { confirmPersonDelete, confirmPersonMerge, mergeTargetOptions, type PersonTarget } from "./personDialogs";

type Sheet = "menu" | "merge" | "cover" | "rename" | "birth" | "groups" | "share" | null;

/**
 * One person's page (web `/album/persons/$id`): the name in the header, a face
 * avatar and photo count under it, then the person's photos with multi-select.
 *
 * The person (name, cover) comes from the mirror, so the header works offline;
 * which photos show the person is not mirrored (faces are online-only, doc 02),
 * so the grid is an online query read a chunk at a time, with the standard
 * offline state. Rename goes through the outbox; cover, merge, delete and
 * "Remove from person" talk to the server (usePersonActions).
 */
export function PersonScreen({ id }: { id: number }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const isOnline = useOnlineStatus();
  const mutations = useMutations();
  const actions = usePersonActions(id);
  const birthDate = useSetPersonBirthDate(id);
  const swapSheet = useSheetSwap();

  const { data: mirrored } = useReactiveQuery(["person", id], (db) => personById(db, id), null, { tables: ["person"] });
  const { data: others } = useReactiveQuery(
    ["people-except", id],
    async (db) => (await people(db)).filter((p) => p.id !== id),
    [] as PersonRow[],
    { tables: ["person"] }
  );
  const fetched = usePersonQuery(id);
  const photos = useDateAlbumPhotoChunksQuery(Photoset.PERSON, { person: id });

  const name = mirrored?.name ?? fetched.data?.name ?? t("person.fallbackTitle");
  const coverHash = mirrored?.cover_photo_hash ?? fetched.data?.face_photo_url ?? null;
  const faceCount = mirrored?.face_count ?? fetched.data?.face_count ?? null;
  const born = fetched.data?.birth_date ?? null;
  const canEditBirthDate = isOnline && fetched.data !== undefined;
  const groupIds = fetched.data?.group_ids;
  const photoCount = photos.data?.pages[0]?.groups.reduce((sum, day) => sum + day.numberOfItems, 0);

  const items = useMemo(
    () => photos.data?.pages.flatMap((page) => page.photos.map(pigPhotoToItem)) ?? [],
    [photos.data]
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = photos;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const removeFromPerson = useMemo<GridExtraAction[]>(
    () => [
      {
        key: "remove-person",
        label: t("person.removeFromPerson"),
        icon: "faces",
        destructive: true,
        onlineOnly: true,
        run: ({ photoIds }, done) => {
          const count = photoIds.length;
          if (count === 0) return;
          Alert.alert(t("person.removeTitle", { count, name }), t("person.removeMessage", { count, name }), [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t("person.removeConfirm"),
              style: "destructive",
              onPress: () => {
                done();
                void actions.removePhotos(photoIds, name);
              },
            },
          ]);
        },
      },
    ],
    [t, name, actions]
  );
  const selection = useGridSelection({}, undefined, removeFromPerson);

  const [sheet, setSheet] = useState<Sheet>(null);
  /** Close the menu, then open `next` once it is gone. */
  const fromMenu = (next: Sheet | (() => void)) => () => {
    setSheet(null);
    swapSheet(() => (typeof next === "function" ? next() : setSheet(next)));
  };

  const confirmDelete = () =>
    confirmPersonDelete(t, name, () => {
      void actions.deletePerson(name).then((ok) => {
        if (ok) goBackOr(router, "/albums/people/all");
      });
    });

  const confirmMerge = (target: PersonTarget) =>
    confirmPersonMerge(t, { name, faceCount }, target, () => {
      void actions.mergeInto(target).then((ok) => {
        if (ok) router.replace(`/albums/people/${target.id}`);
      });
    });

  const saveBirthDate = (value: string | null) => {
    setSheet(null);
    void birthDate.save(value);
  };

  const offlineHint = isOnline ? undefined : t("offline.needsConnection");
  const menu: SheetOption[] = [
    { key: "rename", testID: "person-action-rename", icon: "edit", label: t("mutations.rename"), onPress: fromMenu("rename") },
    {
      key: "birth",
      testID: "person-action-birth-date",
      icon: "calendar",
      label: born ? t("person.changeBirthDate") : t("person.addBirthDate"),
      onPress: fromMenu("birth"),
      disabled: !canEditBirthDate,
      hint: offlineHint,
    },
    ...(born
      ? [
          {
            key: "birth-remove",
            testID: "person-action-birth-date-remove",
            icon: "calendar",
            label: t("person.removeBirthDate"),
            onPress: () => saveBirthDate(null),
            disabled: !canEditBirthDate,
            hint: offlineHint,
          } satisfies SheetOption,
        ]
      : []),
    {
      key: "cover",
      testID: "person-action-cover",
      icon: "photo",
      label: t("person.setCover"),
      onPress: fromMenu("cover"),
      disabled: !isOnline || items.length === 0,
      hint: offlineHint,
    },
    {
      key: "share",
      testID: "person-action-share",
      icon: "sharing",
      label: t("personShare.menuItem"),
      onPress: fromMenu("share"),
      disabled: !isOnline,
      hint: offlineHint,
    },
    {
      key: "groups",
      testID: "person-action-groups",
      icon: "people",
      label: t("personGroups.menuItem"),
      onPress: fromMenu("groups"),
      disabled: !isOnline || groupIds === undefined,
      hint: offlineHint,
    },
    {
      key: "merge",
      testID: "person-action-merge",
      icon: "merge",
      label: t("person.mergeInto"),
      onPress: fromMenu("merge"),
      disabled: !isOnline,
      hint: offlineHint,
    },
    {
      key: "review",
      testID: "person-action-review-faces",
      icon: "faces",
      label: t("person.reviewFaces"),
      onPress: () => {
        setSheet(null);
        router.push(`/albums/faces?tab=labeled&person=${id}`);
      },
      disabled: !isOnline,
      hint: offlineHint,
    },
    {
      key: "delete",
      testID: "person-action-delete",
      icon: "trash",
      label: t("person.delete"),
      destructive: true,
      onPress: fromMenu(confirmDelete),
      disabled: !isOnline,
      hint: offlineHint,
    },
  ];

  const mergeTargets = mergeTargetOptions(t, others, (target) => {
    setSheet(null);
    confirmMerge(target);
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={name}
        fallback="/albums/people/all"
        testID="person-title"
        right={
          <Pressable
            testID="person-menu-button"
            accessibilityRole="button"
            accessibilityLabel={t("person.actions")}
            onPress={() => setSheet("menu")}
            hitSlop={8}
            style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="more" size={24} color={theme.text} />
          </Pressable>
        }
      />
      <View
        testID="person-identity"
        style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 12 }}
      >
        <Image
          testID="person-avatar"
          style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: theme.card }}
          source={coverHash ? { uri: squareThumbnailUrl(base, coverHash), headers } : undefined}
          contentFit="cover"
          cachePolicy="disk"
        />
        <View style={{ flex: 1, gap: 2 }}>
          {photoCount !== undefined || (!isOnline && faceCount != null) ? (
            <Text testID="person-count" style={{ color: theme.muted }}>
              {photoCount !== undefined
                ? t("explore.photoCount", { count: photoCount })
                : t("person.faceCount", { count: faceCount ?? 0 })}
            </Text>
          ) : (
            <Skeleton testID="person-count-loading" width={80} height={14} radius={4} style={{ marginVertical: 3 }} />
          )}
          <PersonBirthDateLine
            birthDate={born}
            canEdit={canEditBirthDate}
            locale={i18n.language}
            onEdit={() => setSheet("birth")}
          />
        </View>
      </View>
      <PersonShareReviewBanner personId={id} name={name} />
      <View style={{ flex: 1 }}>
        <OnlinePhotoGrid
          testID="person-grid"
          items={items}
          isLoading={photos.isLoading}
          isError={photos.isError}
          offlineMessage={t("person.offline")}
          emptyMessage={t("person.empty")}
          onEndReached={loadMore}
          selection={selection}
        />
      </View>
      {selection.overlay}

      <OptionSheet
        visible={sheet === "menu"}
        title={name}
        options={menu}
        onClose={() => setSheet(null)}
        testID="person-menu"
      />
      <OptionSheet
        visible={sheet === "merge"}
        title={t("person.mergeIntoTitle", { name })}
        options={mergeTargets}
        onClose={() => setSheet(null)}
        testID="person-merge-sheet"
      />
      <CoverPicker
        visible={sheet === "cover"}
        items={items}
        onPick={(item) => {
          setSheet(null);
          if (item.imageHash) void actions.setCover(item.imageHash);
        }}
        onEndReached={loadMore}
        onCancel={() => setSheet(null)}
      />
      {sheet === "groups" && groupIds ? (
        <PersonGroupsSheet personId={id} name={name} groupIds={groupIds} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === "share" ? <SharePersonSheet personId={id} name={name} onClose={() => setSheet(null)} /> : null}
      <PersonBirthDatePicker
        visible={sheet === "birth"}
        name={name}
        birthDate={born}
        locale={i18n.language}
        onSave={saveBirthDate}
        onCancel={() => setSheet(null)}
      />
      <TextPromptModal
        visible={sheet === "rename"}
        title={t("mutations.renamePerson")}
        placeholder={t("mutations.personName")}
        initialValue={mirrored?.name ?? fetched.data?.name ?? ""}
        submitLabel={t("mutations.rename")}
        testID="person-rename-prompt"
        onSubmit={(value) => {
          setSheet(null);
          if (value && value !== name) void mutations.renamePerson(id, value);
        }}
        onCancel={() => setSheet(null)}
      />
    </SafeAreaView>
  );
}

/** Pick the person's cover from their photos (web AlbumCoverPickerModal). */
function CoverPicker({
  visible,
  items,
  onPick,
  onEndReached,
  onCancel,
}: {
  visible: boolean;
  items: GridItem[];
  onPick: (item: GridItem) => void;
  onEndReached: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const token = useAccessToken();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable onPress={onCancel} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
        <Pressable
          testID="person-cover-picker"
          onPress={() => {}}
          style={{ backgroundColor: theme.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, height: "75%", paddingTop: 16 }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingBottom: 12 }}>
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("person.chooseCover")}</Text>
            <Pressable testID="person-cover-cancel" onPress={onCancel} hitSlop={8}>
              <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("common.cancel")}</Text>
            </Pressable>
          </View>
          <MirrorGrid
            testID="person-cover-grid"
            items={items}
            serverAddress={serverAddress()}
            accessToken={token}
            onPressItem={onPick}
            onEndReached={onEndReached}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}
