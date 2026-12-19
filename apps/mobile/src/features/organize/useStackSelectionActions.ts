import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError, endpoints, useApiClient } from "@librephotos/api-client";
import { useDb } from "@/db/provider";
import type { GridExtraAction } from "@/features/selection/useGridSelection";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { manualStackMembers, mapLimited } from "./stackLookup";
import { freshDetail, refreshStackPhotos, ownedServerHashes, stackPhotoHashes } from "./refreshStackPhotos";

export const MAX_STACK_LOOKUP = 100;
const LOOKUP_CONCURRENCY = 4;

const refusal = (error: unknown): string | null =>
  error instanceof ApiError && error.status === 400 ? (error.serverMessage ?? "") : null;

export function useStackSelectionActions(): GridExtraAction[] {
  const { t } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const userId = useAuthStore((s) => s.userId);

  return useMemo(() => {
    const deps = { queryClient, client, db };
    const info = (message: string) => pushToast({ level: "info", message });
    const failed = () => pushToast({ level: "error", message: t("stacks.actionFailed") });

    const onServer = async (imageHashes: readonly string[]) => {
      const hashes = await ownedServerHashes(db, [...new Set(imageHashes)], userId);
      const skipped = new Set(imageHashes).size - hashes.length;
      if (skipped > 0) info(t("stacks.skippedLocal", { count: skipped }));
      return hashes;
    };

    const create: GridExtraAction = {
      key: "stack-create",
      label: t("stacks.create"),
      icon: "stack",
      onlineOnly: true,
      run: ({ imageHashes }, done) => {
        if (new Set(imageHashes).size < 2) {
          info(t("stacks.pickTwo"));
          return;
        }
        done();
        void (async () => {
          const hashes = await onServer(imageHashes);
          if (hashes.length < 2) {
            info(t("stacks.pickTwo"));
            return;
          }
          try {
            const result = await endpoints.createManualStack(client, hashes);
            const stack = await endpoints.fetchStack(client, result.stack_id).catch(() => null);
            info(t("stacks.created", { count: result.photo_count }));
            await refreshStackPhotos(deps, [...hashes, ...(stack?.photos ?? []).map((photo) => photo.image_hash)]);
          } catch {
            failed();
          }
        })();
      },
    };

    const merge: GridExtraAction = {
      key: "stack-merge",
      label: t("stacks.merge"),
      icon: "merge",
      onlineOnly: true,
      run: ({ imageHashes }, done) => {
        done();
        void (async () => {
          const hashes = await onServer(imageHashes);
          if (hashes.length === 0) return;
          const touched = new Set(hashes);
          try {
            const result = await endpoints.mergeStacks(client, hashes);
            if (result.status === "no_merge_needed") {
              info(t("stacks.nothingToMerge"));
              return;
            }
            const stack = await endpoints.fetchStack(client, result.stack_id).catch(() => null);
            for (const photo of stack?.photos ?? []) touched.add(photo.image_hash);
            info(t("stacks.merged", { count: result.photo_count }));
          } catch (error) {
            const refused = refusal(error);
            if (refused === null) failed();
            else info(refused || t("stacks.noManualStack"));
          } finally {
            await refreshStackPhotos(deps, touched);
          }
        })();
      },
    };

    const breakApart: GridExtraAction = {
      key: "stack-break",
      label: t("stacks.breakApart"),
      icon: "leave",
      onlineOnly: true,
      run: ({ imageHashes }, done) => {
        if (new Set(imageHashes).size > MAX_STACK_LOOKUP) {
          info(t("stacks.tooMany", { count: MAX_STACK_LOOKUP }));
          return;
        }
        done();
        void (async () => {
          const hashes = await onServer(imageHashes);
          if (hashes.length === 0) return;
          const touched = new Set(hashes);
          try {
            const details = await mapLimited(hashes, LOOKUP_CONCURRENCY, (hash) => freshDetail(deps, hash));
            for (const hash of stackPhotoHashes(details)) touched.add(hash);
            const members = manualStackMembers(details);
            if (members.size === 0) {
              info(t("stacks.noManualStack"));
              return;
            }
            let removed = 0;
            for (const [stackId, stackHashes] of members) {
              const result = await endpoints.removePhotosFromStack(client, stackId, stackHashes);
              removed += result.removed_count;
            }
            info(t("stacks.brokenApart", { count: removed }));
          } catch {
            failed();
          } finally {
            await refreshStackPhotos(deps, touched);
          }
        })();
      },
    };

    return [create, merge, breakApart];
  }, [t, client, db, queryClient, pushToast, userId]);
}
