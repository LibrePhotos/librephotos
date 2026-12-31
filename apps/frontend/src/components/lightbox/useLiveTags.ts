import type { Tag } from "@librephotos/api-client";
import { useState } from "react";
import { useFetchPhotoTagsQuery, useFetchTagsQuery, usePhotoTagChangeMutation } from "../../api_client/tags/hooks";

type Pending = Readonly<{ name: string; kind: "add" | "remove" }>;

export type ShownTag = Readonly<{ name: string; tag: Tag | undefined; pending: boolean }>;

export function useLiveTags(photoId: string) {
  const { data: photoTags } = useFetchPhotoTagsQuery(photoId);
  const { data: allTags } = useFetchTagsQuery();
  const { mutateAsync: change } = usePhotoTagChangeMutation();
  const [pending, setPending] = useState<readonly Pending[]>([]);
  const tags = photoTags ?? [];

  const busy = (name: string) => pending.some(entry => entry.name === name);
  const run = (entry: Pending, request: Promise<Tag>) => {
    setPending(list => [...list, entry]);
    void request.catch(() => undefined).finally(() => setPending(list => list.filter(other => other !== entry)));
  };

  const removing = new Set(pending.filter(entry => entry.kind === "remove").map(entry => entry.name));
  const shown: ShownTag[] = [
    ...tags.map(tag => ({ name: tag.name, tag, pending: removing.has(tag.name) })),
    ...pending
      .filter(entry => entry.kind === "add" && !tags.some(tag => tag.name === entry.name))
      .map(entry => ({ name: entry.name, tag: undefined, pending: true })),
  ].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  const add = (typed: string) => {
    const name = typed.trim();
    if (name === "" || busy(name) || tags.some(tag => tag.name === name)) return;
    const known = allTags?.find(tag => tag.name === name);
    run({ name, kind: "add" }, change({ photoId, kind: "add", name, tag: known }));
  };

  const remove = (tag: Tag) => {
    if (busy(tag.name)) return;
    run({ name: tag.name, kind: "remove" }, change({ photoId, kind: "remove", tag }));
  };

  return { shown, allTags: allTags ?? [], add, remove };
}
