import { endpoints } from "@librephotos/api-client";
import type { MoveTagParams } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { refreshTagViews } from "./tagRefresh";

type MoveTagVariables = MoveTagParams & { parentName: string | null };

export const useMoveTagMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name, parent, parentName }: MoveTagVariables) => {
      await endpoints.moveTag(apiClient, id, parent);
      notification.moveTag(name, parentName);
    },
    onSuccess: () => refreshTagViews(queryClient),
  });
};
