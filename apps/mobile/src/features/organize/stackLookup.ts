import type { Photo } from "@librephotos/api-client";

export type ManualStackMembers = Map<string, string[]>;

export function manualStackMembers(details: readonly Pick<Photo, "image_hash" | "stacks">[]): ManualStackMembers {
  const members: ManualStackMembers = new Map();
  for (const detail of details) {
    for (const stack of detail.stacks ?? []) {
      if (stack.type !== "manual") continue;
      const hashes = members.get(stack.id) ?? [];
      if (!hashes.includes(detail.image_hash)) hashes.push(detail.image_hash);
      members.set(stack.id, hashes);
    }
  }
  return members;
}

export async function mapLimited<T, R>(items: readonly T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await run(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
