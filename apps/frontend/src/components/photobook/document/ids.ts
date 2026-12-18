import type { PhotoBookDocument } from "@librephotos/api-client";

export function takenIds(document: Pick<PhotoBookDocument, "pages">): Set<string> {
  return new Set(document.pages.flatMap(page => [page.id, ...page.items.map(item => item.id)]));
}

export function freeId(prefix: string, taken: Set<string>): string {
  let counter = taken.size + 1;
  while (taken.has(`${prefix}${counter}`)) counter += 1;
  const id = `${prefix}${counter}`;
  taken.add(id);
  return id;
}
