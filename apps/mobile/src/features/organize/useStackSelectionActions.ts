import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, photoKeys, stackKeys, useApiClient, type Photo } from "@librephotos/api-client";
import { useDb } from "@/db/provider";
import type { GridExtraAction } from "@/features/selection/useGridSelection";
import { fetchIntoCache } from "@/features/viewer/usePhotoDetail";
import { useToastStore } from "@/stores/toasts";
import { manualStackMembers, mapLimited } from "./stackLookup";

export const MAX_STACK_LOOKUP = 100;
const LOOKUP_CONCURRENCY = 4;

export function useStackSelectionActions(): GridExtraAction[] {
  const { t } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);

  return useMemo(() => {
    const info = (message: string) => pushToast({ level: "info", message });
    const failed = () => pushToast({ level: "error", message: t("stacks.actionFailed") });

    const refresh = (hashes: readonly string[]) => {
      void queryClient.invalidateQueries({ queryKey: stackKeys.all });
      for (const hash of hashes) void queryClient.invalidateQueries({ queryKey: photoKeys.detail(hash) });
    };

    const lookup = (hashes: readonly string[]) =>
      mapLimited(hashes, LOOKUP_CONCURRENCY, (hash) =>
        queryClient.fetchQuery<Photo>({ queryKey: photoKeys.detail(hash), queryFn: () => fetchIntoCache(client, db, hash) })
      );

    const withStacks = async (
      hashes: readonly string[],
      act: (members: Map<string, string[]>) => Promise<void>
    ): Promise<void> => {
      if (hashes.length > MAX_STACK_LOOKUP) {
        info(t("stacks.tooMany", { count: MAX_STACK_LOOKUP }));
        return;
      }
      try {
        const members = manualStackMembers(await lookup(hashes));
        if (members.size === 0) {
          info(t("stacks.noManualStack"));
          return;
        }
        await act(members);
      } catch {
        failed();
      }
    };

    const create: GridExtraAction = {
      key: "stack-create",
      label: t("stacks.create"),
      icon: "stack",
      onlineOnly: true,
      run: ({ imageHashes }, done) => {
        if (imageHashes.length < 2) {
          info(t("stacks.pickTwo"));
          return;
        }
        endpoints.createManualStack(client, imageHashes).then(
          (result) => {
            refresh(imageHashes);
            info(t("stacks.created", { count: result.photo_count }));
            done();
          },
          failed
        );
      },
    };

    const merge: GridExtraAction = {
      key: "stack-merge",
      label: t("stacks.merge"),
      icon: "merge",
      onlineOnly: true,
      run: ({ imageHashes }, done) =>
        void withStacks(imageHashes, async (members) => {
          if (members.size < 2) {
            info(t("stacks.nothingToMerge"));
            return;
          }
          const result = await endpoints.mergeStacks(client, imageHashes);
          refresh([...imageHashes, ...[...members.values()].flat()]);
          info(t("stacks.merged", { count: result.photo_count }));
          done();
        }),
    };

    const breakApart: GridExtraAction = {
      key: "stack-break",
      label: t("stacks.breakApart"),
      icon: "leave",
      onlineOnly: true,
      run: ({ imageHashes }, done) =>
        void withStacks(imageHashes, async (members) => {
          let removed = 0;
          for (const [stackId, hashes] of members) {
            const result = await endpoints.removePhotosFromStack(client, stackId, hashes);
            removed += result.removed_count;
          }
          refresh(imageHashes);
          info(t("stacks.brokenApart", { count: removed }));
          done();
        }),
    };

    return [create, merge, breakApart];
  }, [t, client, db, queryClient, pushToast]);
}
