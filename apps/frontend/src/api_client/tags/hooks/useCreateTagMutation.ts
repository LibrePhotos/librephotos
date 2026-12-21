import { endpoints } from "@librephotos/api-client";
import type { CreateTagParams } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { refreshTagViews } from "./tagRefresh";

export const useCreateTagMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, parent }: CreateTagParams) => {
      const tag = await endpoints.createTag(apiClient, name, parent);
      notification.createTag(name);
      return tag;
    },
    onSuccess: () => refreshTagViews(queryClient),
  });
};
