export function spreadNumbers(spreadIndex: number, pageCount: number): readonly number[] {
  if (spreadIndex === 0) return [];
  const left = spreadIndex * 2 - 1;
  return left + 1 < pageCount ? [left, left + 1] : [left];
}
