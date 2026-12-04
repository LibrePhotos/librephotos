import { endpoints, jobKeys, POLL_IDLE_MS, pollWhile, type LibraryPreparation } from "@librephotos/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { startJob } from "../startJob";

function scanIsOpen({ scan }: LibraryPreparation): boolean {
  return scan.state === "waiting" || scan.state === "running";
}

function isPreparing(preparation: LibraryPreparation): boolean {
  const { state } = preparation.recognition;
  return scanIsOpen(preparation) || preparation.download !== null || state === "waiting" || state === "running";
}

export function useLibraryPreparationQuery({ watch }: Readonly<{ watch: boolean }>) {
  return useQuery({
    queryKey: jobKeys.preparation(),
    queryFn: () => endpoints.fetchLibraryPreparation(apiClient),
    refetchInterval: watch ? pollWhile(isPreparing, POLL_IDLE_MS) : pollWhile(scanIsOpen, false),
    refetchOnWindowFocus: true,
  });
}

export function useStartRecognitionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => startJob(() => endpoints.startRecognition(apiClient)),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: jobKeys.all }),
        queryClient.invalidateQueries({ queryKey: jobKeys.worker() }),
      ]),
  });
}
