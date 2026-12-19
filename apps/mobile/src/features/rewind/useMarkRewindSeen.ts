import { useMutation, useQueryClient } from "@tanstack/react-query";
import { endpoints, useApiClient, userKeys, type User } from "@librephotos/api-client";

type MarkSeen = Readonly<{ userId: number; year: number }>;

export function useMarkRewindSeen() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const putInCache = (userId: number, change: (user: User) => User) =>
    queryClient.setQueriesData({ queryKey: userKeys.selfDetails() }, (old: User | undefined) =>
      old?.id === userId ? change(old) : old
    );
  return useMutation({
    mutationFn: ({ userId, year }: MarkSeen) => endpoints.updateUserPartial(client, userId, { rewind_seen_year: year }),
    onMutate: ({ userId, year }) => {
      putInCache(userId, (user) => ({ ...user, rewind_seen_year: year }));
    },
    onSuccess: (user) => {
      putInCache(user.id, () => user);
    },
  });
}
