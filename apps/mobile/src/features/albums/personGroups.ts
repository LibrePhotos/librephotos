import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { albumKeys, endpoints, useApiClient, type Person, type PersonGroup } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";

export const SHARED_WITH_ME = "shared";

export type PeopleFilter = number | typeof SHARED_WITH_ME | undefined;

export function groupNameTaken(groups: readonly PersonGroup[], name: string, except?: number): boolean {
  const wanted = name.trim().toLocaleLowerCase();
  return groups.some((group) => group.id !== except && group.name.trim().toLocaleLowerCase() === wanted);
}

export function groupIdsByPerson(people: readonly Person[] | undefined): ReadonlyMap<number, readonly number[]> {
  return new Map((people ?? []).map((person) => [person.id, person.group_ids ?? []]));
}

export function effectivePeopleFilter(
  filter: PeopleFilter,
  groups: readonly PersonGroup[] | undefined,
  sharedCount: number
): PeopleFilter {
  if (filter === SHARED_WITH_ME) return sharedCount > 0 ? filter : undefined;
  if (filter === undefined || groups === undefined) return undefined;
  return groups.some((group) => group.id === filter) ? filter : undefined;
}

export function inGroup(groupIds: readonly number[] | undefined, groupId: number | undefined): boolean {
  return groupId === undefined || (groupIds ?? []).includes(groupId);
}

export function usePersonGroupsQuery() {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.personGroups(),
    queryFn: () => endpoints.fetchPersonGroups(client),
  });
}

export function usePeopleGroupIds() {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.peopleAlbumsRaw(),
    queryFn: () => endpoints.fetchPeopleAlbums(client),
    select: groupIdsByPerson,
  });
}

export function usePersonGroupMutations() {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const failed = () => pushToast({ level: "error", message: t("personGroups.failed") });
  const refreshGroups = () => queryClient.invalidateQueries({ queryKey: albumKeys.personGroups() });

  const create = useMutation({
    mutationFn: (name: string) => endpoints.createPersonGroup(client, name),
    onSuccess: (created) => {
      pushToast({ level: "info", message: t("personGroups.created", { name: created.name }) });
      return refreshGroups();
    },
    onError: failed,
  });

  const rename = useMutation({
    mutationFn: ({ id, newName }: { id: number; name: string; newName: string }) =>
      endpoints.renamePersonGroup(client, id, newName),
    onSuccess: (_, { name, newName }) => {
      pushToast({ level: "info", message: t("personGroups.renamed", { oldName: name, newName }) });
      return refreshGroups();
    },
    onError: failed,
  });

  const remove = useMutation({
    mutationFn: ({ id }: { id: number; name: string }) => endpoints.deletePersonGroup(client, id),
    onSuccess: (_, { name }) => {
      pushToast({ level: "info", message: t("personGroups.deleted", { name }) });
      return queryClient.invalidateQueries({ queryKey: albumKeys.peopleAlbums() });
    },
    onError: failed,
  });

  return { create, rename, remove };
}

export function useSetPersonGroups(personId: number, onSaved: (groupIds: number[]) => void, onFailed: () => void) {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  return useMutation({
    scope: { id: `person-groups-${personId}` },
    mutationFn: (groupIds: number[]) => endpoints.setPersonGroups(client, personId, groupIds),
    onSuccess: ({ group_ids }) => {
      onSaved(group_ids);
      queryClient.setQueryData<Person[]>(albumKeys.peopleAlbumsRaw(), (people) =>
        people?.map((person) => (person.id === personId ? { ...person, group_ids } : person))
      );
      queryClient.setQueryData<Person>(albumKeys.personRaw(personId), (person) =>
        person ? { ...person, group_ids } : person
      );
      return queryClient.invalidateQueries({ queryKey: albumKeys.personGroups() });
    },
    onError: () => {
      pushToast({ level: "error", message: t("personGroups.saveFailed") });
      onFailed();
    },
  });
}
