import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { albumKeys, type UserAlbumInfo } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { useSheetSwap } from "@/components/sheetSwap";
import { TextPromptModal } from "@/components/TextPromptModal";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import {
  collectionNameTaken,
  toggledId,
  useAlbumCollectionMutations,
  useAlbumCollectionsQuery,
  useSetAlbumCollections,
} from "./albumCollections";

export function AlbumCollectionsSheet({
  albumId,
  title,
  collectionIds,
  onClose,
}: {
  albumId: number;
  title: string;
  collectionIds: readonly number[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const collectionsQuery = useAlbumCollectionsQuery();
  const { create } = useAlbumCollectionMutations();
  const [checked, setChecked] = useState<number[]>(() => [...collectionIds]);
  const latest = useRef<number[]>([...collectionIds]);
  const [step, setStep] = useState<"list" | "new" | null>("list");
  const swap = useSheetSwap();
  const collections = collectionsQuery.data ?? [];
  const offlineHint = t("offline.needsConnection");

  const save = useSetAlbumCollections(albumId, () => {
    const stored = queryClient
      .getQueryData<UserAlbumInfo[]>(albumKeys.userAlbums())
      ?.find((album) => album.id === albumId)?.collection_ids;
    latest.current = [...(stored ?? collectionIds)];
    setChecked(latest.current);
  });

  const change = (next: number[]) => {
    latest.current = next;
    setChecked(next);
    save.mutate(next);
  };

  const swapTo = (next: "list" | "new") => {
    setStep(null);
    swap(() => setStep(next));
  };

  const createAndFile = async (name: string) => {
    if (collectionNameTaken(collections, name)) {
      pushToast({ level: "error", message: t("albumCollections.alreadyExists", { name }) });
      return;
    }
    const created = await create.mutateAsync(name).catch(() => null);
    if (created && !latest.current.includes(created.id)) change([...latest.current, created.id]);
  };

  const options: SheetOption[] = [
    ...collections.map(
      (collection): SheetOption => ({
        key: `collection-${collection.id}`,
        icon: "folders",
        label: collection.name,
        selected: checked.includes(collection.id),
        disabled: !isOnline,
        hint: isOnline ? undefined : offlineHint,
        onPress: () => change(toggledId(latest.current, collection.id)),
      })
    ),
    {
      key: "new",
      icon: "add",
      label: t("albumCollections.new"),
      disabled: !isOnline || collectionsQuery.data === undefined || create.isPending,
      hint: isOnline ? undefined : offlineHint,
      onPress: () => swapTo("new"),
    },
  ];

  return (
    <>
      <OptionSheet
        visible={step === "list"}
        title={t("albumCollections.dialogTitle", { title })}
        options={options}
        onClose={onClose}
        closeLabel={t("common.done")}
        testID="album-collections"
      >
        <View style={{ gap: 8, paddingBottom: 8 }}>
          {!isOnline ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="offline" size={14} color={theme.muted} />
              <Text testID="album-collections-offline" style={{ color: theme.muted, fontSize: 13, flex: 1 }}>
                {offlineHint}
              </Text>
            </View>
          ) : null}
          {collectionsQuery.isError ? (
            <Text testID="album-collections-error" style={{ color: theme.muted, fontSize: 13 }}>
              {t("albumCollections.loadFailed")}
            </Text>
          ) : collectionsQuery.data !== undefined && collections.length === 0 ? (
            <Text testID="album-collections-none" style={{ color: theme.muted, fontSize: 13 }}>
              {t("albumCollections.none")}
            </Text>
          ) : null}
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("albumCollections.savedAsYouTick")}</Text>
        </View>
      </OptionSheet>
      <TextPromptModal
        visible={step === "new"}
        title={t("albumCollections.new")}
        placeholder={t("albumCollections.name")}
        submitLabel={t("albumCollections.create")}
        testID="album-collections-new-prompt"
        onSubmit={(name) => {
          if (name) void createAndFile(name);
          swapTo("list");
        }}
        onCancel={() => swapTo("list")}
      />
    </>
  );
}
