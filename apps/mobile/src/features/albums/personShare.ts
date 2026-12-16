import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { albumKeys, endpoints, photoGridKeys, useApiClient, type PersonSharing } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";

export type PersonSharingChoice = { recipient_ids: number[]; share_location: boolean; share_other_people: boolean };

export function sharingChoice(sharing: PersonSharing): PersonSharingChoice {
  return {
    recipient_ids: sharing.recipients.map((user) => user.id),
    share_location: sharing.share_location,
    share_other_people: sharing.share_other_people,
  };
}

export function waitingForReview(sharing: PersonSharing | undefined): number {
  if (!sharing || sharing.recipients.length === 0) return 0;
  return sharing.pending_count;
}

export function usePersonSharingQuery(personId: number, enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.personSharing(personId),
    queryFn: () => endpoints.fetchPersonSharing(client, personId),
    enabled,
  });
}

export function usePersonSharingPendingQuery(personId: number, enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.personSharingPending(personId),
    queryFn: () => endpoints.fetchPersonSharingPending(client, personId),
    enabled,
  });
}

export function useSetPersonSharing(personId: number, onFailed: () => void) {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  return useMutation({
    scope: { id: `person-sharing-${personId}` },
    mutationFn: (choice: PersonSharingChoice) => endpoints.setPersonSharing(client, personId, choice),
    onSuccess: (sharing) => {
      queryClient.setQueryData(albumKeys.personSharing(personId), sharing);
      return queryClient.invalidateQueries({ queryKey: albumKeys.personSharingPending(personId) });
    },
    onError: () => {
      pushToast({ level: "error", message: t("personShare.saveFailed") });
      onFailed();
    },
  });
}

export function useReviewPersonSharing(personId: number) {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  return useMutation({
    mutationFn: ({ approve, decline }: { approve: string[]; decline: string[] }) =>
      endpoints.reviewPersonSharing(client, personId, approve, decline),
    onSuccess: (sharing, { approve }) => {
      pushToast({ level: "info", message: t("personShare.reviewed", { count: approve.length }) });
      queryClient.setQueryData(albumKeys.personSharing(personId), sharing);
      return queryClient.invalidateQueries({ queryKey: albumKeys.personSharingPending(personId) });
    },
    onError: () => pushToast({ level: "error", message: t("personShare.reviewFailed") }),
  });
}

export function useSharedPeopleWithMeQuery(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.sharedWithMeGroups("people"),
    queryFn: () => endpoints.fetchSharedPeopleWithMe(client),
    enabled,
  });
}

export function useSharedPersonPhotosQuery(personId: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.sharedWithMeGroup("people", String(personId)),
    queryFn: () => endpoints.fetchSharedPersonPhotos(client, personId),
  });
}
