import { useCallback, useMemo } from "react";
import type { CompletePersonFace } from "../../../api_client/faces/types";
import { isFoldable } from "../faceGridRows";

export function useCollapseAll(
  groups: readonly CompletePersonFace[],
  collapsed: ReadonlySet<number>,
  setCollapsed: (groupIds: number[]) => void
) {
  const foldable = useMemo(() => groups.filter(isFoldable), [groups]);
  const allCollapsed = foldable.length > 0 && foldable.every(group => collapsed.has(group.id));
  const toggleAllCollapsed = useCallback(
    () => setCollapsed(allCollapsed ? [] : foldable.map(group => group.id)),
    [allCollapsed, foldable, setCollapsed]
  );
  return { allCollapsed, toggleAllCollapsed, canCollapse: foldable.length > 0 };
}
