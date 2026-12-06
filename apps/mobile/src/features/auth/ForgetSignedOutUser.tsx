import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLiveQueryClient } from "@/db/provider";
import { useTimelineFilterStore } from "@/features/timeline/timelineFilter";

export function ForgetSignedOutUser() {
  const mirror = useLiveQueryClient();
  const server = useQueryClient();
  useEffect(() => {
    mirror.clear();
    server.removeQueries();
    useTimelineFilterStore.getState().reset();
  }, [mirror, server]);
  return null;
}
