import type { TagAncestor } from "@librephotos/api-client";

export type TagNode = Readonly<{ id: number; name: string; parent: number | null }>;

function ancestorsIn(byId: ReadonlyMap<number, TagNode>, id: number): TagAncestor[] {
  const path: TagAncestor[] = [];
  const seen = new Set<number>([id]);
  let parent = byId.get(id)?.parent ?? null;
  while (parent !== null && !seen.has(parent)) {
    const step = byId.get(parent);
    if (!step) break;
    seen.add(parent);
    path.unshift({ id: step.id, name: step.name });
    parent = step.parent;
  }
  return path;
}

export function ancestorsOf(tags: readonly TagNode[], id: number): TagAncestor[] {
  return ancestorsIn(new Map(tags.map(tag => [tag.id, tag])), id);
}

export function subtreeIds(tags: readonly TagNode[], id: number): ReadonlySet<number> {
  const inside = new Set<number>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const tag of tags) {
      if (tag.parent !== null && inside.has(tag.parent) && !inside.has(tag.id)) {
        inside.add(tag.id);
        grew = true;
      }
    }
  }
  return inside;
}

export function pathPrefixes(tags: readonly TagNode[]): (id: number) => string {
  const byId = new Map(tags.map(tag => [tag.id, tag]));
  const known = new Map<number, string>();
  return id => {
    const cached = known.get(id);
    if (cached !== undefined) return cached;
    const prefix = ancestorsIn(byId, id)
      .map(step => `${step.name} › `)
      .join("");
    known.set(id, prefix);
    return prefix;
  };
}
