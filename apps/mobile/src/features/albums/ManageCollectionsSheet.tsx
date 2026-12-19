import { useState } from "react";
import { Alert, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { AlbumCollection } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { useSheetSwap } from "@/components/sheetSwap";
import { TextPromptModal } from "@/components/TextPromptModal";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { collectionNameTaken, useAlbumCollectionMutations, useAlbumCollectionsQuery } from "./albumCollections";

type Step =
  | { kind: "list" }
  | { kind: "row"; collection: AlbumCollection }
  | { kind: "new" }
  | { kind: "rename"; collection: AlbumCollection }
  | null;

export function ManageCollectionsSheet({
  counts,
  onClose,
}: {
  counts: ReadonlyMap<number, number>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const pushToast = useToastStore((s) => s.push);
  const collectionsQuery = useAlbumCollectionsQuery();
  const { create, rename, remove } = useAlbumCollectionMutations();
  const [step, setStep] = useState<Step>({ kind: "list" });
  const swap = useSheetSwap();
  const collections = collectionsQuery.data ?? [];
  const offlineHint = t("offline.needsConnection");

  const then = (next: Step | (() => void)) => () => {
    setStep(null);
    swap(() => (typeof next === "function" ? next() : setStep(next)));
  };
  const backToList = then({ kind: "list" });

  const refuseTaken = (name: string, except?: number) => {
    if (!collectionNameTaken(collections, name, except)) return false;
    pushToast({ level: "error", message: t("albumCollections.alreadyExists", { name }) });
    return true;
  };

  const confirmDelete = (collection: AlbumCollection) =>
    Alert.alert(
      t("albumCollections.deleteTitle", { name: collection.name }),
      t("albumCollections.deleteMessage", { name: collection.name }),
      [
        { text: t("common.cancel"), style: "cancel", onPress: () => setStep({ kind: "list" }) },
        {
          text: t("albumCollections.deleteConfirm"),
          style: "destructive",
          onPress: () => {
            remove.mutate({ id: collection.id, name: collection.name });
            setStep({ kind: "list" });
          },
        },
      ]
    );

  const listOptions: SheetOption[] = [
    ...collections.map((collection): SheetOption => {
      const count = t("albumCollections.albumCount", { count: counts.get(collection.id) ?? 0 });
      return {
        key: `collection-${collection.id}`,
        icon: "folders",
        label: collection.name,
        hint: isOnline ? count : `${count} · ${offlineHint}`,
        disabled: !isOnline,
        onPress: then({ kind: "row", collection }),
      };
    }),
    {
      key: "new",
      icon: "add",
      label: t("albumCollections.new"),
      disabled: !isOnline || collectionsQuery.data === undefined,
      hint: isOnline ? undefined : offlineHint,
      onPress: then({ kind: "new" }),
    },
  ];

  const row = step?.kind === "row" ? step.collection : null;
  const rowOptions: SheetOption[] = row
    ? [
        {
          key: "rename",
          icon: "edit",
          label: t("albumCollections.rename"),
          onPress: then({ kind: "rename", collection: row }),
        },
        {
          key: "delete",
          icon: "trash",
          label: t("albumCollections.delete"),
          destructive: true,
          onPress: then(() => confirmDelete(row)),
        },
      ]
    : [];

  const renaming = step?.kind === "rename" ? step.collection : null;

  return (
    <>
      <OptionSheet
        visible={step?.kind === "list"}
        title={t("albumCollections.manage")}
        options={listOptions}
        onClose={onClose}
        closeLabel={t("common.done")}
        testID="manage-collections"
      >
        <View style={{ gap: 8, paddingBottom: 8 }}>
          {!isOnline ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="offline" size={14} color={theme.muted} />
              <Text testID="manage-collections-offline" style={{ color: theme.muted, fontSize: 13, flex: 1 }}>
                {offlineHint}
              </Text>
            </View>
          ) : null}
          {collectionsQuery.isError ? (
            <Text testID="manage-collections-error" style={{ color: theme.muted, fontSize: 13 }}>
              {t("albumCollections.loadFailed")}
            </Text>
          ) : collectionsQuery.data !== undefined && collections.length === 0 ? (
            <Text testID="manage-collections-none" style={{ color: theme.muted, fontSize: 13 }}>
              {t("albumCollections.none")}
            </Text>
          ) : null}
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("albumCollections.manageHint")}</Text>
        </View>
      </OptionSheet>
      <OptionSheet
        visible={row !== null}
        title={row?.name ?? ""}
        options={rowOptions}
        onClose={backToList}
        testID="collection-row"
      />
      <TextPromptModal
        visible={step?.kind === "new"}
        title={t("albumCollections.new")}
        placeholder={t("albumCollections.name")}
        submitLabel={t("albumCollections.create")}
        testID="collection-new-prompt"
        onSubmit={(name) => {
          setStep(null);
          if (name && !refuseTaken(name)) create.mutate(name);
          backToList();
        }}
        onCancel={backToList}
      />
      <TextPromptModal
        visible={renaming !== null}
        title={t("albumCollections.renameTitle", { name: renaming?.name ?? "" })}
        placeholder={t("albumCollections.name")}
        initialValue={renaming?.name ?? ""}
        submitLabel={t("albumCollections.rename")}
        testID="collection-rename-prompt"
        onSubmit={(newName) => {
          setStep(null);
          if (renaming && newName && newName !== renaming.name && !refuseTaken(newName, renaming.id)) {
            rename.mutate({ id: renaming.id, name: renaming.name, newName });
          }
          backToList();
        }}
        onCancel={backToList}
      />
    </>
  );
}
