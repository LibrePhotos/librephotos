import { useEffect, useMemo, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useIsFocused } from "expo-router";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints, jobKeys, POLL_IDLE_MS, pollWhile, useApiClient } from "@librephotos/api-client";
import { isPreparing, searchPreparation, type SearchPreparation } from "./searchPreparation";

export type PendingSearch = SearchPreparation & {
  onAction?: () => void;
  actionLoading: boolean;
};

const followPreparation = pollWhile(isPreparing, POLL_IDLE_MS);

function useAppInForeground(): boolean {
  const [state, setState] = useState<AppStateStatus>(AppState.currentState);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", setState);
    return () => subscription.remove();
  }, []);
  return state !== "background" && state !== "inactive";
}

export function useSearchPreparation(wanted: boolean, refetch: () => Promise<unknown>): PendingSearch | undefined {
  const { t } = useTranslation();
  const focused = useIsFocused();
  const foreground = useAppInForeground();
  const enabled = wanted && focused && foreground;
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { data: preparation } = useQuery({
    queryKey: jobKeys.preparation(),
    queryFn: () => endpoints.fetchLibraryPreparation(client),
    refetchInterval: followPreparation,
    enabled,
  });
  const start = useMutation({
    mutationFn: () => endpoints.startRecognition(client),
    onSettled: () => queryClient.invalidateQueries({ queryKey: jobKeys.preparation() }),
  });
  const { mutate, isPending } = start;

  const pending = useMemo<PendingSearch | undefined>(() => {
    if (!enabled || preparation === undefined) return undefined;
    const found = searchPreparation(preparation, t);
    if (found === undefined) return undefined;
    if (found.actionLabel === undefined) return { ...found, actionLoading: false };
    return { ...found, onAction: () => mutate(), actionLoading: isPending };
  }, [enabled, preparation, t, mutate, isPending]);

  const [shown, setShown] = useState(pending);
  if (pending !== undefined && pending !== shown) setShown(pending);
  if (!enabled && shown !== undefined) setShown(undefined);
  const isOver = enabled && pending === undefined && shown !== undefined;
  useEffect(() => {
    if (!isOver) return undefined;
    let isCurrent = true;
    void refetch().finally(() => {
      if (isCurrent) setShown(undefined);
    });
    return () => {
      isCurrent = false;
    };
  }, [isOver, refetch]);

  return enabled ? (pending ?? shown) : undefined;
}
