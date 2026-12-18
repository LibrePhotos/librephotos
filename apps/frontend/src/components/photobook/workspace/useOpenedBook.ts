import { photoBookKeys, usePhotoBookQuery, type PhotoBook } from "@librephotos/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

const FRESH_MS = 15_000;

export function freshBook(data: PhotoBook | undefined, updatedAt: number, now: number): PhotoBook | null {
  return data !== undefined && updatedAt > 0 && now - updatedAt < FRESH_MS ? data : null;
}

export function useOpenedBook(bookId: string) {
  const queryClient = useQueryClient();
  const [initial, setInitial] = useState<PhotoBook | null>(() => {
    const state = queryClient.getQueryState<PhotoBook>(photoBookKeys.detail(bookId));
    return freshBook(state?.data, state?.dataUpdatedAt ?? 0, Date.now());
  });
  const query = usePhotoBookQuery(bookId);
  const { refetch } = query;
  const openedFromCache = initial !== null;
  useEffect(() => {
    if (openedFromCache) return;
    let live = true;
    void refetch().then(answer => {
      if (live && answer.isSuccess) setInitial(current => current ?? answer.data);
    });
    return () => {
      live = false;
    };
  }, [refetch, openedFromCache]);
  useEffect(
    () => () => {
      queryClient.removeQueries({ queryKey: photoBookKeys.detail(bookId), exact: true });
      void queryClient.invalidateQueries({ queryKey: photoBookKeys.list() });
    },
    [queryClient, bookId]
  );
  if (initial === null && query.isSuccess && query.isFetchedAfterMount) setInitial(query.data);
  const reload = useCallback(async () => {
    const answer = await refetch();
    return answer.data ?? null;
  }, [refetch]);
  return { query, initial, reload };
}
