export const FUSION_K = 60;
export const SEMANTIC_FLOOR = 0.15;
export const SEMANTIC_TOP_K = 100;

export type Weighted = { lexical: number; semantic: number };
const EVEN: Weighted = { lexical: 1, semantic: 1 };

export function cutSemantic<K>(scored: readonly { id: K; score: number }[], floor: number = SEMANTIC_FLOOR): K[] {
  return scored.filter(s => s.score >= floor).map(s => s.id);
}

export function fuse<K>(lexical: readonly K[], semantic: readonly K[], k: number = FUSION_K, weights: Weighted = EVEN): K[] {
  const totals = new Map<K, number>();
  const add = (weight: number, ranked: readonly K[]) =>
    ranked.forEach((key, rank) => totals.set(key, (totals.get(key) ?? 0) + weight / (k + rank + 1)));
  add(weights.lexical, lexical);
  add(weights.semantic, semantic);
  const order = new Map<K, number>();
  [...lexical, ...semantic].forEach((key, i) => {
    if (!order.has(key)) order.set(key, i);
  });
  return [...totals.keys()].sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0) || (order.get(a) ?? 0) - (order.get(b) ?? 0));
}

export type Ranked = { id: string; created_at: number | null };
export type FusedOrder = "relevance" | "newest" | "oldest";

export function fuseRows<R extends Ranked>(lexical: readonly R[], semantic: readonly R[], order: FusedOrder, k: number = FUSION_K): R[] {
  const rows = new Map<string, R>();
  for (const r of [...lexical, ...semantic]) if (!rows.has(r.id)) rows.set(r.id, r);
  const ids = fuse(
    lexical.map(r => r.id),
    semantic.map(r => r.id),
    k,
  );
  const fused = ids.flatMap(id => rows.get(id) ?? []);
  if (order === "relevance") return fused;
  const dir = order === "oldest" ? -1 : 1;
  return fused.sort((a, b) => dir * ((b.created_at ?? 0) - (a.created_at ?? 0)) || dir * b.id.localeCompare(a.id));
}
