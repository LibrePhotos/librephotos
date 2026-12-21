import { endpoints } from "@librephotos/api-client";
import type { RenameTagParams } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { mutationErrorMeta, type MutationErrorOptions } from "../../mutationErrors";
import { refreshTagViews } from "./tagRefresh";

export const useRenameTagMutation = ({
  announces = true,
  ...options
}: MutationErrorOptions & { announces?: boolean } = {}) => {
  const queryClient = useQueryClient();
  return useMutation({
    meta: mutationErrorMeta(options),
    mutationFn: async ({ id, name, newName }: RenameTagParams) => {
      await endpoints.renameTag(apiClient, id, newName);
      if (announces) notification.renameTag(name, newName);
    },
    onSuccess: () => refreshTagViews(queryClient),
  });
};
