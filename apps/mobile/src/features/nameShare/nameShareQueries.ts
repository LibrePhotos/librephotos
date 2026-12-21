import { useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints, faceKeys, nameShareKeys, useApiClient, type NameShare, type NameShareChoice } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";

export function useNameShares(enabled = true) {
  const client = useApiClient();
  const selfId = useAuthStore((s) => s.userId);
  const query = useQuery({
    queryKey: nameShareKeys.list(),
    queryFn: () => endpoints.fetchNameShares(client),
    enabled,
  });
  const shares: NameShare[] = query.data ?? [];
  return {
    query,
    given: shares.filter((share) => share.owner.id === selfId),
    received: shares.filter((share) => share.recipient.id === selfId),
  };
}

export function useInvalidateNameShares() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: nameShareKeys.all });
    void queryClient.invalidateQueries({ queryKey: faceKeys.all });
  };
}

export const EVERYONE: NameShareChoice = { everyone: true, group_ids: [] };

export function choiceOf(share: NameShare | undefined): NameShareChoice {
  if (!share || share.everyone !== false) return EVERYONE;
  return { everyone: false, group_ids: (share.groups ?? []).map((group) => group.id) };
}

export function toggledGroup(choice: NameShareChoice, groupId: number): NameShareChoice {
  const ids = choice.group_ids.includes(groupId)
    ? choice.group_ids.filter((id) => id !== groupId)
    : [...choice.group_ids, groupId];
  return { everyone: false, group_ids: ids };
}

export function isComplete(choice: NameShareChoice): boolean {
  return choice.everyone || choice.group_ids.length > 0;
}

export function sharedWhat(share: NameShare, everyone: string): string {
  if (share.everyone !== false) return everyone;
  return (share.groups ?? []).map((group) => group.name).join(" · ");
}
