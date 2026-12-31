import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { areFaceListsSettling, subscribeToFaceListsSettling } from "../faceListCache";

export function useFaceListsSettling(): boolean {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (listener: () => void) => subscribeToFaceListsSettling(queryClient, listener),
    [queryClient]
  );
  return useSyncExternalStore(subscribe, () => areFaceListsSettling(queryClient));
}
