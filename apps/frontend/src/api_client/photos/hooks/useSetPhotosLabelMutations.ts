import { endpoints, photoKeys, userKeys, type ColorLabel, type Pick } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { invalidatePhotoLists } from "../invalidatePhotoLists";
import { selectionArgs, singlePhotoHash, type PhotoSelection } from "../photoSelection";

export type SetPhotosColorLabelRequest = PhotoSelection & { color_label: ColorLabel };
export type SetPhotosPickRequest = PhotoSelection & { pick: Pick };

function useAfterLabelling() {
  const queryClient = useQueryClient();
  return (selection: PhotoSelection) => {
    invalidatePhotoLists(queryClient);
    void queryClient.invalidateQueries({ queryKey: userKeys.selfDetails() });
    const imageHash = singlePhotoHash(selection);
    if (imageHash === undefined) return undefined;
    return queryClient.invalidateQueries({ queryKey: photoKeys.detail(imageHash) });
  };
}

export const useSetPhotosColorLabelMutation = () => {
  const refresh = useAfterLabelling();
  return useMutation({
    mutationFn: async (request: SetPhotosColorLabelRequest) => {
      const [imageHashes, selectAll] = selectionArgs(request);
      const data = await endpoints.setPhotosColorLabel(apiClient, imageHashes, request.color_label, selectAll);
      notification.photosLabelled(data.count ?? imageHashes.length);
      return data;
    },
    onSuccess: (_data, request) => refresh(request),
  });
};

export const useSetPhotosPickMutation = () => {
  const refresh = useAfterLabelling();
  return useMutation({
    mutationFn: async (request: SetPhotosPickRequest) => {
      const [imageHashes, selectAll] = selectionArgs(request);
      const data = await endpoints.setPhotosPick(apiClient, imageHashes, request.pick, selectAll);
      notification.photosLabelled(data.count ?? imageHashes.length);
      return data;
    },
    onSuccess: (_data, request) => refresh(request),
  });
};
