import { useState } from "react";
import { Alert } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, photoGridKeys, tagKeys, useApiClient } from "@librephotos/api-client";
import { tagAlbumsList } from "@librephotos/local-db";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { TextPromptModal } from "@/components/TextPromptModal";
import { useDb, useReactiveQuery } from "@/db/provider";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";

export type TagRef = { id: number; name: string };

type Step = "menu" | "rename" | "merge" | null;

const SHEET_SWAP_MS = 300;

export function TagMenu({ tag, onClose, onDeleted }: { tag: TagRef; onClose: () => void; onDeleted?: () => void }) {
  const { t } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);
  const [step, setStep] = useState<Step>("menu");

  const { data: others } = useReactiveQuery(
    ["tag-merge-candidates", tag.id],
    async (d) => (await tagAlbumsList(d, "name")).filter((other) => other.id !== tag.id),
    [],
    { tables: ["tag_album"] }
  );

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: tagKeys.all });
    void queryClient.invalidateQueries({ queryKey: photoGridKeys.tagAlbum(String(tag.id)) });
    if (userId != null) void runSync(db, { userId, reason: "manual" });
  };

  const rename = useMutation({
    mutationFn: (name: string) => endpoints.renameTag(client, tag.id, name),
    onSuccess: () => {
      pushToast({ level: "info", message: t("tag.renamed") });
      refresh();
    },
    onError: () => pushToast({ level: "error", message: t("tag.renameFailed") }),
    onSettled: onClose,
  });

  const merge = useMutation({
    mutationFn: (source: TagRef) => endpoints.mergeTags(client, tag.id, source.id),
    onSuccess: () => {
      pushToast({ level: "info", message: t("tag.merged") });
      refresh();
    },
    onError: () => pushToast({ level: "error", message: t("tag.mergeFailed") }),
    onSettled: onClose,
  });

  const remove = useMutation({
    mutationFn: () => endpoints.deleteTag(client, tag.id),
    onSuccess: () => {
      pushToast({ level: "info", message: t("tag.deleted") });
      refresh();
      onDeleted?.();
    },
    onError: () => pushToast({ level: "error", message: t("tag.deleteFailed") }),
    onSettled: onClose,
  });

  const then = (next: Step | (() => void)) => () => {
    setStep(null);
    setTimeout(() => (typeof next === "function" ? next() : setStep(next)), SHEET_SWAP_MS);
  };

  const confirmDelete = () =>
    Alert.alert(t("tag.deleteTitle", { name: tag.name }), t("tag.deleteMessage"), [
      { text: t("common.cancel"), style: "cancel", onPress: onClose },
      { text: t("tag.deleteConfirm"), style: "destructive", onPress: () => remove.mutate() },
    ]);

  const confirmMerge = (source: TagRef) => {
    const names = { source: source.name, target: tag.name };
    Alert.alert(t("tag.mergeTitle", names), t("tag.mergeMessage", names), [
      { text: t("common.cancel"), style: "cancel", onPress: onClose },
      { text: t("tag.mergeConfirm"), style: "destructive", onPress: () => merge.mutate(source) },
    ]);
  };

  const offline = isOnline ? {} : { disabled: true, hint: t("offline.needsConnection") };
  const menu: SheetOption[] = [
    { key: "rename", icon: "edit", label: t("tag.rename"), onPress: then("rename"), ...offline },
    { key: "merge", icon: "merge", label: t("tag.merge"), onPress: then("merge"), ...offline },
    { key: "delete", icon: "trash", label: t("tag.delete"), destructive: true, onPress: then(confirmDelete), ...offline },
  ];

  const mergeOptions: SheetOption[] =
    others.length > 0
      ? others.map((other) => ({
          key: String(other.id),
          icon: "tags",
          label: other.title,
          onPress: then(() => confirmMerge({ id: other.id, name: other.title })),
        }))
      : [{ key: "none", label: t("tag.noOtherTags"), disabled: true, onPress: () => {} }];

  return (
    <>
      <OptionSheet visible={step === "menu"} title={tag.name} options={menu} onClose={onClose} testID="tag-menu" />
      <OptionSheet
        visible={step === "merge"}
        title={t("tag.mergePick", { name: tag.name })}
        options={mergeOptions}
        onClose={onClose}
        testID="tag-merge"
      />
      <TextPromptModal
        visible={step === "rename"}
        title={t("tag.rename")}
        initialValue={tag.name}
        submitLabel={t("mutations.rename")}
        testID="tag-rename-prompt"
        onSubmit={(value) => {
          setStep(null);
          const name = value.trim();
          if (name && name !== tag.name) rename.mutate(name);
          else onClose();
        }}
        onCancel={onClose}
      />
    </>
  );
}
