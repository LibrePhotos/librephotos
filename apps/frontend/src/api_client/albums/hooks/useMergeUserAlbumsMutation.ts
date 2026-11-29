import { albumKeys, endpoints, photoGridKeys } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { mutationErrorMeta, type MutationErrorOptions } from "../../mutationErrors";
import type { MergeUserAlbumsParams } from "../types";

export const useMergeUserAlbumsMutation = (options: MutationErrorOptions = {}) => {
  const queryClient = useQueryClient();
  return useMutation({
    meta: mutationErrorMeta(options),
    mutationFn: async ({ targetId, sourceIds }: MergeUserAlbumsParams) => {
      const result = await endpoints.mergeUserAlbums(apiClient, targetId, sourceIds);
      notification.mergeAlbums(result.merged);
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: albumKeys.all }),
        queryClient.invalidateQueries({ queryKey: photoGridKeys.all }),
      ]),
  });
};
