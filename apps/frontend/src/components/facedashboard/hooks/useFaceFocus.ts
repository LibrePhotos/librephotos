import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import type { CompletePersonFace } from "../../../api_client/faces/types";
import { faceAfter } from "../faceNeighbours";
import type { ReturnedName } from "./useSharedNames";
import type { FaceCell } from "./useVirtualizedGrid";

type NextFocus =
  | Readonly<{ from: number; to: number }>
  | Readonly<{ fromGroup: number; toGroup: number }>
  | Readonly<{ backGroup: number }>;

const isDue = (pending: NextFocus, groups: readonly CompletePersonFace[]) => {
  if ("backGroup" in pending) {
    return groups.some(group => group.id === pending.backGroup && group.faces.some(face => !face.isTemp));
  }
  return "fromGroup" in pending
    ? groups.every(group => group.id !== pending.fromGroup)
    : !hasFace(groups, pending.from);
};

const hasFace = (groups: readonly CompletePersonFace[], faceId: number) =>
  groups.some(group => group.faces.some(face => !face.isTemp && face.id === faceId));

export function useFaceFocus(
  container: RefObject<HTMLElement | null>,
  scrollToFace: (faceId: number) => void,
  groups: readonly CompletePersonFace[],
  returned: ReturnedName | null
) {
  const shownGroups = useRef(groups);
  const nextFocus = useRef<NextFocus | null>(null);

  useEffect(() => {
    shownGroups.current = groups;
  }, [groups]);

  const focusFace = useCallback(
    (faceId: number) => {
      const find = () => container.current?.querySelector<HTMLElement>(`[data-face-id="${faceId}"]`);
      const shown = find();
      if (shown) {
        shown.focus();
        return;
      }
      scrollToFace(faceId);
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => find()?.focus()));
    },
    [container, scrollToFace]
  );

  const answered = useCallback((face: FaceCell) => {
    const next = faceAfter(shownGroups.current, new Set([face.id]), face.id);
    nextFocus.current = next ? { from: face.id, to: next.id } : null;
  }, []);

  const groupAnswered = useCallback((groupId: number) => {
    const at = shownGroups.current.findIndex(group => group.id === groupId);
    const next = shownGroups.current[at + 1] ?? shownGroups.current[at - 1];
    nextFocus.current = at !== -1 && next ? { fromGroup: groupId, toGroup: next.id } : null;
  }, []);

  const focusGroup = useCallback(
    (groupId: number) => {
      const card = container.current?.querySelector(`[data-group-id="${groupId}"]`);
      const button = card?.querySelector<HTMLElement>('[data-answer="yes"]') ?? card?.querySelector("button");
      button?.focus();
    },
    [container]
  );

  useLayoutEffect(() => {
    if (returned) nextFocus.current = { backGroup: returned.groupId };
  }, [returned]);

  useLayoutEffect(() => {
    const pending = nextFocus.current;
    if (!pending || !isDue(pending, groups)) return;
    nextFocus.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && !container.current?.contains(active)) return;
    if ("backGroup" in pending) {
      if (active === document.body && !document.querySelector('[aria-modal="true"]')) focusGroup(pending.backGroup);
    } else if ("toGroup" in pending) focusGroup(pending.toGroup);
    else if (hasFace(groups, pending.to)) focusFace(pending.to);
  }, [groups, returned, focusFace, focusGroup, container]);

  return { focusFace, answered, groupAnswered };
}
