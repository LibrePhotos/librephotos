import { useEffect, useSyncExternalStore } from "react";
import type { CompletePersonFace } from "../../api_client/faces";
import { useFetchSharedNamesQuery } from "../../api_client/faces/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { FACES_SEARCH_DEFAULTS } from "../facedashboard/facesTab";
import { isSharedName } from "../facedashboard/sharedNameGroups";
import { markNamesSeen, seenNamesOf, subscribeSeenNames } from "./seenNames";
import { useNameShares } from "./useNameShares";

const DEFAULT_VIEW = { method: FACES_SEARCH_DEFAULTS.method, minConfidence: FACES_SEARCH_DEFAULTS.minConfidence };

export function useFacesNamedBy(enabled: boolean): (ownerId: number) => number {
  const { data: names = [] } = useFetchSharedNamesQuery(DEFAULT_VIEW, enabled);
  return ownerId =>
    names.filter(name => name.sharedName?.from.id === ownerId).reduce((sum, name) => sum + name.face_count, 0);
}

export function useHasNewNames(): boolean {
  const { received, selfId } = useNameShares();
  const { data: names = [] } = useFetchSharedNamesQuery(DEFAULT_VIEW, received.length > 0);
  const seen = new Set(useSyncExternalStore(subscribeSeenNames, () => seenNamesOf(selfId).join(",")).split(","));
  return received.length > 0 && names.some(name => !seen.has(String(name.id)));
}

export function useNamesLookedAt(shown: readonly CompletePersonFace[]): void {
  const { data: self } = useCurrentUserSelfDetailsQuery();
  const userId = self?.id;
  const names = shown
    .filter(isSharedName)
    .map(group => group.id)
    .join(",");
  useEffect(() => {
    if (userId !== undefined && names !== "") markNamesSeen(userId, names.split(",").map(Number));
  }, [userId, names]);
}
