import { ApiError, endpoints, userKeys, type User } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TimelineFilter } from "../../../components/photolist/timelineFilter";
import { SHOW_EVERYTHING } from "../../../components/photolist/timelineFilter";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";

type SaveTimelineFilterRequest = {
  userId: number;
  filter: TimelineFilter;
};

export function compactTimelineFilter(filter: TimelineFilter): User["default_timeline_filter"] {
  const saved: User["default_timeline_filter"] = {};
  if (filter.media !== SHOW_EVERYTHING.media) saved.media = filter.media;
  if (filter.hide_screenshots) saved.hide_screenshots = true;
  if (filter.hide_documents) saved.hide_documents = true;
  if (filter.favorites) saved.favorites = true;
  if (filter.color_label) saved.color_label = filter.color_label;
  if (filter.pick) saved.pick = filter.pick;
  return saved;
}

export const useSaveTimelineFilterMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, filter }: SaveTimelineFilterRequest) =>
      endpoints.updateUserPartial(apiClient, userId, { default_timeline_filter: compactTimelineFilter(filter) }),
    onSuccess: async user => {
      await queryClient.cancelQueries({ queryKey: userKeys.selfDetails() });
      queryClient.setQueriesData({ queryKey: userKeys.selfDetails() }, (old: User | undefined) =>
        old?.id === user.id ? user : old
      );
      void queryClient.invalidateQueries({ queryKey: userKeys.selfDetails() });
    },
    onError: error => notification.saveFailed(error instanceof ApiError ? error.serverMessage : null),
  });
};
