import { useCallback, useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { endpoints, tagKeys, useApiClient, type PhotoCategory } from "@librephotos/api-client";
import type { IconName } from "@/components/Icon";
import { useDb } from "@/db/provider";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";
import { BulkTagSheet, type BulkTagResult } from "./BulkTagSheet";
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
  return items.some((item) => item.photoId !== null && (item.ownerId === undefined || item.ownerId === userId));
}

type Tagging = { photos: string[]; done: () => void };

export function useBulkEdits(): { actions: BulkEditAction[]; sheet: ReactElement } {
  const { t } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);
  const [tagging, setTagging] = useState<Tagging | null>(null);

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
    ],
    [t, client, send]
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

  const sheet = <BulkTagSheet photos={tagging?.photos ?? null} onClose={onTagged} />;

  return { actions, sheet };
}
