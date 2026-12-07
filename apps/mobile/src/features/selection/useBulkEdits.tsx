import { useCallback, useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  endpoints,
  tagKeys,
  useApiClient,
  type DateTimeChange,
  type GeocodeResult,
  type PhotoCategory,
} from "@librephotos/api-client";
import type { IconName } from "@/components/Icon";
import { useDb } from "@/db/provider";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";
import { LocationEditModal } from "@/features/viewer/LocationEditModal";
import { TimestampPickerModal } from "@/features/viewer/TimestampPickerModal";
import { toNaiveTimestamp } from "@/features/viewer/timestamp";
import { BulkTagSheet, type BulkTagResult } from "./BulkTagSheet";
import { ShiftDateSheet } from "./ShiftDateSheet";
import { sendInChunks } from "./sendInChunks";

export type BulkPicked = { photoIds: string[]; imageHashes: string[] };

export type BulkEditAction = {
  key: string;
  label: string;
  icon: IconName;
  onlineOnly: true;
  run: (picked: BulkPicked, done: () => void) => void;
};

const CATEGORIES: readonly { category: PhotoCategory; icon: IconName }[] = [
  { category: "photo", icon: "photo" },
  { category: "screenshot", icon: "screenshot" },
  { category: "document", icon: "document" },
];

export function ownsAny(items: readonly { photoId: string | null; ownerId?: number }[], userId: number | null): boolean {
  return userId !== null && items.some((item) => item.photoId !== null && item.ownerId === userId);
}

type Tagging = { photos: string[]; done: () => void };

type Dating = { kind: "set-date" | "shift-date" | "set-location"; photos: string[]; done: () => void };

export function useBulkEdits(): { actions: BulkEditAction[]; sheet: ReactElement } {
  const { t, i18n } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);
  const [tagging, setTagging] = useState<Tagging | null>(null);
  const [dating, setDating] = useState<Dating | null>(null);

  const pullChanges = useCallback(() => {
    if (userId != null) void runSync(db, { userId, reason: "manual" });
  }, [db, userId]);

  const send = useCallback(
    async (imageHashes: string[], request: (part: string[]) => Promise<{ count?: number }>, doneKey: string) => {
      const outcome = await sendInChunks(imageHashes, async (part) => (await request(part)).count ?? 0);
      if (outcome.sent === 0) {
        pushToast({ level: "error", message: t("selection.editFailed") });
        return;
      }
      pushToast({ level: "info", message: t(doneKey, { count: outcome.changed }) });
      if (outcome.failed > 0) {
        pushToast({ level: "error", message: t("selection.editPartlyFailed", { count: outcome.failed }) });
      }
      pullChanges();
    },
    [pushToast, t, pullChanges]
  );

  const actions = useMemo<BulkEditAction[]>(
    () => [
      {
        key: "add-tag",
        label: t("selection.addTag"),
        icon: "tags",
        onlineOnly: true,
        run: ({ imageHashes }, done) => {
          if (imageHashes.length === 0) return;
          setTagging({ photos: imageHashes, done });
        },
      },
      ...CATEGORIES.map(({ category, icon }): BulkEditAction => ({
        key: `mark-${category}`,
        label: t(`selection.markAs.${category}`),
        icon,
        onlineOnly: true,
        run: ({ imageHashes }, done) => {
          done();
          if (imageHashes.length === 0) return;
          void send(
            imageHashes,
            (part) => endpoints.setPhotosCategory(client, part, category),
            "selection.categoryDone"
          );
        },
      })),
      ...([true, false] as const).map(
        (isPublic): BulkEditAction => ({
          key: isPublic ? "make-public" : "make-private",
          label: isPublic ? t("selection.makePublic") : t("selection.makePrivate"),
          icon: isPublic ? "public" : "private",
          onlineOnly: true,
          run: ({ imageHashes }, done) => {
            done();
            if (imageHashes.length === 0) return;
            void send(
              imageHashes,
              (part) => endpoints.setPhotosPublic(client, part, isPublic),
              isPublic ? "selection.madePublic" : "selection.madePrivate"
            );
          },
        })
      ),
      ...([
        ["set-date", "selection.setDate", "calendar"],
        ["shift-date", "selection.shiftDate", "recent"],
        ["set-location", "selection.setLocation", "location"],
      ] as const).map(
        ([kind, label, icon]): BulkEditAction => ({
          key: kind,
          label: t(label),
          icon,
          onlineOnly: true,
          run: ({ imageHashes }, done) => {
            if (imageHashes.length === 0) return;
            setDating({ kind, photos: imageHashes, done });
          },
        })
      ),
    ],
    [t, client, send]
  );

  const changeDates = useCallback(
    (change: DateTimeChange) => {
      const current = dating;
      setDating(null);
      if (!current) return;
      current.done();
      let skipped = 0;
      void send(
        current.photos,
        async (part) => {
          const answer = await endpoints.setPhotosDateTime(client, part, change);
          skipped += answer.skipped_without_date;
          return answer;
        },
        "selection.dateDone"
      ).then(() => {
        if (skipped > 0) pushToast({ level: "info", message: t("selection.dateSkipped", { count: skipped }) });
      });
    },
    [dating, send, client, pushToast, t]
  );

  const setLocation = useCallback(
    (place: GeocodeResult) => {
      const current = dating;
      setDating(null);
      if (!current) return;
      current.done();
      void send(
        current.photos,
        (part) => endpoints.setPhotosLocation(client, part, { lat: place.lat, lon: place.lon, overwrite: true }),
        "selection.locationDone"
      );
    },
    [dating, send, client]
  );

  const onTagged = useCallback(
    (result: BulkTagResult | null) => {
      const current = tagging;
      setTagging(null);
      if (result === null) return;
      current?.done();
      if (result.kind === "failed") {
        pushToast({ level: "error", message: t("viewer.tagsError") });
        return;
      }
      pushToast({ level: "info", message: t("selection.tagged", { count: result.sent, name: result.name }) });
      if (result.failed > 0) {
        pushToast({ level: "error", message: t("selection.editPartlyFailed", { count: result.failed }) });
      }
      void queryClient.invalidateQueries({ queryKey: tagKeys.all });
    },
    [tagging, pushToast, t, queryClient]
  );

  const sheet = (
    <>
      <BulkTagSheet photos={tagging?.photos ?? null} onClose={onTagged} />
      <TimestampPickerModal
        visible={dating?.kind === "set-date"}
        value={null}
        locale={i18n.language}
        onSave={(date) => changeDates({ mode: "set", datetime: toNaiveTimestamp(date) })}
        onCancel={() => setDating(null)}
      />
      <ShiftDateSheet
        visible={dating?.kind === "shift-date"}
        count={dating?.photos.length ?? 0}
        onShift={(seconds) => changeDates({ mode: "shift", seconds })}
        onCancel={() => setDating(null)}
      />
      <LocationEditModal
        visible={dating?.kind === "set-location"}
        hasLocation={false}
        onPick={setLocation}
        onRemove={() => setDating(null)}
        onCancel={() => setDating(null)}
      />
    </>
  );

  return { actions, sheet };
}
