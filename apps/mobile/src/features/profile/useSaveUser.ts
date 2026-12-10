import { useQueryClient } from "@tanstack/react-query";
import { endpoints, useApiClient, userKeys, type User } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";

export function useSaveUser(): (patch: Record<string, unknown> | FormData) => Promise<User> {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.userId);
  return async (patch) => {
    if (userId == null) throw new Error("Not signed in");
    const updated = await endpoints.updateUserPartial(client, userId, patch);
    queryClient.setQueryData(userKeys.selfDetail(userId), updated);
    return updated;
  };
}
