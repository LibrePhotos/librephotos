type Box = { y: number; height: number };

export type ListGeometry = {
  getLayout: (index: number) => Box | undefined;
  getFirstItemOffset: () => number;
  computeVisibleIndices: () => { startIndex: number; endIndex: number };
};

export function topRowIndex(list: ListGeometry, scrollY: number, topInset: number): number | null {
  const viewTop = scrollY + topInset - list.getFirstItemOffset();
  const { startIndex, endIndex } = list.computeVisibleIndices();
  for (let i = Math.max(startIndex, 0); i <= endIndex; i++) {
    const row = list.getLayout(i);
    if (row && row.y + row.height > viewTop + 1) return i;
  }
  return null;
}

export type ScrollableList = ListGeometry & {
  getAbsoluteLastScrollOffset: () => number;
  scrollToIndex: (target: { index: number; animated: boolean; viewOffset: number }) => Promise<void>;
};

const MAX_CORRECTIONS = 2;
const CLOSE_ENOUGH = 2;

export async function landOnRow(list: ScrollableList, index: number, topInset: number, cancelled: () => boolean): Promise<void> {
  for (let attempt = 0; attempt <= MAX_CORRECTIONS; attempt++) {
    await list.scrollToIndex({ index, animated: false, viewOffset: -topInset });
    const row = list.getLayout(index);
    if (cancelled() || !row) return;
    const wanted = row.y + list.getFirstItemOffset() - topInset;
    if (Math.abs(list.getAbsoluteLastScrollOffset() - wanted) <= CLOSE_ENOUGH) return;
  }
}
