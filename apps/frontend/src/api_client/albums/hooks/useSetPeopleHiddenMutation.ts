import { albumKeys, endpoints } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { mutationErrorMeta, type MutationErrorOptions } from "../../mutationErrors";

type SetPeopleHiddenParams = { ids: readonly string[]; hidden: boolean };

export const useSetPeopleHiddenMutation = (options: MutationErrorOptions = {}) => {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: albumKeys.peopleAlbums() });
  return useMutation({
    meta: mutationErrorMeta(options),
    mutationFn: async ({ ids, hidden }: SetPeopleHiddenParams) => {
      const result = await endpoints.setPeopleHidden(apiClient, ids, hidden);
      notification.hidePeople(result.people, hidden, async () => {
        await endpoints.setPeopleHidden(apiClient, ids, !hidden);
        await refresh();
      });
    },
    onSuccess: refresh,
  });
};
