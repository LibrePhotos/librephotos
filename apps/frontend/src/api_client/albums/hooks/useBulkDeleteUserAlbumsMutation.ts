import { albumKeys, endpoints, photoGridKeys } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { mutationErrorMeta, type MutationErrorOptions } from "../../mutationErrors";
import type { BulkDeleteUserAlbumsParams } from "../types";

export const useBulkDeleteUserAlbumsMutation = (options: MutationErrorOptions = {}) => {
  const queryClient = useQueryClient();
  return useMutation({
    meta: mutationErrorMeta(options),
    mutationFn: async ({ ids }: BulkDeleteUserAlbumsParams) => {
      const result = await endpoints.bulkDeleteUserAlbums(apiClient, ids);
      notification.deleteAlbumsBulk(result.deleted);
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: albumKeys.all }),
        queryClient.invalidateQueries({ queryKey: photoGridKeys.all }),
      ]),
  });
};
