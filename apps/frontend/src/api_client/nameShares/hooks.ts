import { endpoints, faceKeys, nameShareKeys } from "@librephotos/api-client";
import type { NameShareChoice } from "@librephotos/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../service/notifications";
import { apiClient } from "../api";

export const useNameSharesQuery = (enabled = true) =>
  useQuery({
    queryKey: nameShareKeys.list(),
    queryFn: () => endpoints.fetchNameShares(apiClient),
    enabled,
  });

type CreateParams = Readonly<{ recipientId: number; recipientName: string; choice: NameShareChoice }>;

export const useCreateNameShareMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ recipientId, choice }: CreateParams) => endpoints.createNameShare(apiClient, recipientId, choice),
    onSuccess: (_, { recipientName }) => {
      notification.namesShared(recipientName);
      return queryClient.invalidateQueries({ queryKey: nameShareKeys.all });
    },
  });
};

type UpdateParams = Readonly<{ shareId: number; choice: NameShareChoice }>;

export const useUpdateNameShareMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ shareId, choice }: UpdateParams) => endpoints.updateNameShare(apiClient, shareId, choice),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: nameShareKeys.all }),
  });
};

type DeleteParams = Readonly<{ shareId: number; side: "owner" | "recipient"; name: string }>;

export const useDeleteNameShareMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ shareId }: DeleteParams) => endpoints.deleteNameShare(apiClient, shareId),
    onSuccess: (_, { side, name }) => {
      if (side === "owner") notification.namesShareStopped(name);
      else notification.namesFromStopped(name);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: nameShareKeys.all }),
        queryClient.invalidateQueries({ queryKey: faceKeys.all }),
      ]);
    },
  });
};
