import { jobKeys, statsKeys, userKeys } from "@librephotos/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useLibraryPreparationQuery } from "../../api_client/jobs/hooks";
import { invalidatePhotoLists } from "../../api_client/photos/invalidatePhotoLists";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { useJobQueue } from "../../hooks/useJobQueue";
import { firstMark, nextRefresh } from "./libraryRefresh";

export function LibraryRefresher() {
  const queryClient = useQueryClient();
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { data: preparation } = useLibraryPreparationQuery({ watch: false });
  const { busy, job } = useJobQueue();

  const queue = `${busy}:${job?.job_id ?? ""}`;
  const lastQueue = useRef(queue);
  useEffect(() => {
    if (lastQueue.current === queue) return;
    lastQueue.current = queue;
    void queryClient.invalidateQueries({ queryKey: jobKeys.preparation() });
  }, [queue, queryClient]);

  const scan = preparation?.scan;
  const libraryEmpty = user === undefined ? undefined : user.photo_count === 0;
  const mark = useRef<ReturnType<typeof firstMark> | null>(null);
  useEffect(() => {
    if (scan === undefined || libraryEmpty === undefined) return;
    const next = nextRefresh(mark.current ?? firstMark(scan, libraryEmpty), scan);
    mark.current = next.mark;
    if (!next.refresh) return;
    invalidatePhotoLists(queryClient);
    void queryClient.invalidateQueries({ queryKey: userKeys.selfDetails() });
    void queryClient.invalidateQueries({ queryKey: statsKeys.counts() });
  }, [scan, libraryEmpty, queryClient]);

  return null;
}
