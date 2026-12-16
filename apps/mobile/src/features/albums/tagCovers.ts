import { useMemo } from "react";
import { useTagAlbumsQuery } from "@librephotos/api-client";

type TagWithCovers = { id: number; cover_photos: readonly { image_hash: string }[] };

export function tagCoverHashes(tags: readonly TagWithCovers[] | undefined): ReadonlyMap<number, string> {
  const covers = new Map<number, string>();
  for (const tag of tags ?? []) {
    const first = tag.cover_photos[0];
    if (first) covers.set(tag.id, first.image_hash);
  }
  return covers;
}

export function withFallbackCovers<T extends { id: string | number; coverHash: string | null }>(
  items: readonly T[],
  covers: ReadonlyMap<number, string>
): T[] {
  return items.map((item) => (item.coverHash ? item : { ...item, coverHash: covers.get(Number(item.id)) ?? null }));
}

export function useTagCovers(): ReadonlyMap<number, string> {
  const { data } = useTagAlbumsQuery();
  return useMemo(() => tagCoverHashes(data), [data]);
}
