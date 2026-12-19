import { useState } from "react";
import { Alert } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { albumKeys, endpoints, useApiClient } from "@librephotos/api-client";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { useDb } from "@/db/provider";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";
import { AlbumCoverPicker, type CoverCandidate } from "./AlbumCoverPicker";

type Step = "menu" | "cover" | null;

const SHEET_SWAP_MS = 300;

export function EventMenu({
  event,
  photos,
  onClose,
  onDeleted,
}: {
  event: { id: number; title: string; coverHash: string | null };
  photos: CoverCandidate[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);
  const [step, setStep] = useState<Step>("menu");

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: albumKeys.autoAlbums() });
    if (userId != null) void runSync(db, { userId, reason: "manual" });
  };

  const setCover = useMutation({
    mutationFn: (photoId: string | null) => endpoints.setAutoAlbumCover(client, event.id, photoId),
    onSuccess: () => {
      pushToast({ level: "info", message: t("event.coverSet") });
      refresh();
    },
    onError: () => pushToast({ level: "error", message: t("event.coverFailed") }),
    onSettled: onClose,
  });

  const remove = useMutation({
    mutationFn: () => endpoints.deleteAutoAlbum(client, event.id),
    onSuccess: () => {
      pushToast({ level: "info", message: t("event.deleted") });
      refresh();
      onDeleted();
    },
    onError: () => pushToast({ level: "error", message: t("event.deleteFailed") }),
    onSettled: onClose,
  });

  const then = (next: Step | (() => void)) => () => {
    setStep(null);
    setTimeout(() => (typeof next === "function" ? next() : setStep(next)), SHEET_SWAP_MS);
  };

  const confirmDelete = () =>
    Alert.alert(t("event.deleteTitle", { title: event.title }), t("event.deleteMessage"), [
      { text: t("common.cancel"), style: "cancel", onPress: onClose },
      { text: t("event.deleteConfirm"), style: "destructive", onPress: () => remove.mutate() },
    ]);

  const offline = isOnline ? {} : { disabled: true, hint: t("offline.needsConnection") };
  const menu: SheetOption[] = [
    {
      key: "cover",
      icon: "photo",
      label: t("event.setCover"),
      onPress: then("cover"),
      ...offline,
      disabled: !isOnline || photos.length === 0,
    },
    { key: "delete", icon: "trash", label: t("event.delete"), destructive: true, onPress: then(confirmDelete), ...offline },
  ];

  return (
    <>
      <OptionSheet visible={step === "menu"} title={event.title} options={menu} onClose={onClose} testID="event-menu" />
      <AlbumCoverPicker
        visible={step === "cover"}
        photos={photos}
        currentCoverHash={event.coverHash}
        automaticHint={t("event.automaticCoverHint")}
        onPick={(photo) => {
          setStep(null);
          setCover.mutate(photo?.photoId ?? null);
        }}
        onClose={onClose}
      />
    </>
  );
}
