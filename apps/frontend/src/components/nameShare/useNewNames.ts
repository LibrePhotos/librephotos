import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import { useFetchSharedNamesQuery } from "../../api_client/faces/hooks";
import { readStored, STORAGE_KEYS, subscribeStored, writeStored } from "../../util/storage";
import { FACES_SEARCH_DEFAULTS } from "../facedashboard/facesTab";
import { useShowsSharing } from "../sharing/useShowsSharing";
import { useNameShares } from "./useNameShares";

const SeenShares = z.number().array();

const readSeen = () => readStored(STORAGE_KEYS.nameSharesSeen, SeenShares, []);
const seenKey = () => readSeen().join(",");
const subscribe = (listener: () => void) => subscribeStored(STORAGE_KEYS.nameSharesSeen, listener);

const DEFAULT_VIEW = { method: FACES_SEARCH_DEFAULTS.method, minConfidence: FACES_SEARCH_DEFAULTS.minConfidence };

export function useFacesNamedBy(enabled: boolean): (ownerId: number) => number {
  const { data: names = [] } = useFetchSharedNamesQuery(DEFAULT_VIEW, enabled);
  return ownerId =>
    names.filter(name => name.sharedName?.from.id === ownerId).reduce((sum, name) => sum + name.face_count, 0);
}

export function useHasNewNames(): boolean {
  const { received } = useNameShares();
  const seen = new Set(useSyncExternalStore(subscribe, seenKey).split(",").map(Number));
  const unseen = received.filter(share => !seen.has(share.id));
  const facesNamedBy = useFacesNamedBy(unseen.length > 0);
  return unseen.some(share => facesNamedBy(share.owner.id) > 0);
}

export function useNamesLookedAt(looking: boolean): void {
  const showsSharing = useShowsSharing();
  const { received } = useNameShares(looking && showsSharing);
  const shareIds = looking ? received.map(share => share.id).join(",") : "";
  useEffect(() => {
    if (shareIds === "") return;
    const seen = readSeen();
    const added = shareIds
      .split(",")
      .map(Number)
      .filter(id => !seen.includes(id));
    if (added.length > 0) writeStored(STORAGE_KEYS.nameSharesSeen, [...seen, ...added]);
  }, [shareIds]);
}
