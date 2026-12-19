import { useQuery } from "@tanstack/react-query";
import { endpoints, memoryKeys, useApiClient, type Memory, type PigPhoto } from "@librephotos/api-client";
import { useOnlineStatus } from "@/hooks/use-online-status";

const FRESH_MS = 5 * 60 * 1000;

export type ServerMemories =
  | Readonly<{ source: "server"; memories: readonly Memory[] }>
  | Readonly<{ source: "pending" }>
  | Readonly<{ source: "local" }>;

export function useMemoriesQuery(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: memoryKeys.list(),
    queryFn: () => endpoints.fetchMemories(client),
    enabled,
    staleTime: FRESH_MS,
  });
}

export function useServerMemories(): ServerMemories {
  const online = useOnlineStatus();
  const query = useMemoriesQuery(online);
  if (!online) return { source: "local" };
  if (query.data) return { source: "server", memories: query.data.results };
  if (query.isError) return { source: "local" };
  return { source: "pending" };
}

export type StoryItem = Readonly<{ photo: PigPhoto; memory: Memory }>;

export function storyItems(memories: readonly Memory[], id: string): StoryItem[] {
  const chosen = id === "all" ? memories : memories.filter((memory) => memory.id === id);
  return chosen.flatMap((memory) => memory.items.map((photo) => ({ photo, memory })));
}
