import { endpoints } from "@librephotos/api-client";
import type { DeleteTagParams } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { refreshTagViews } from "./tagRefresh";

export const useDeleteTagMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: DeleteTagParams) => {
      await endpoints.deleteTag(apiClient, id);
      notification.deleteTag(name);
    },
    onSuccess: () => refreshTagViews(queryClient),
  });
};
