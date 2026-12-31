import { endpoints } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import type { MergeTagsParams } from "../types";
import { refreshTagViews } from "./tagRefresh";

export const useMergeTagsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name, sourceId, sourceName }: MergeTagsParams) => {
      await endpoints.mergeTags(apiClient, id, sourceId);
      notification.mergeTags(sourceName, name);
    },
    onSuccess: () => refreshTagViews(queryClient),
  });
};
