import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import type { CompletePersonFace } from "../../../api_client/faces/types";
import { faceAfter } from "../faceNeighbours";
import type { FaceCell } from "./useVirtualizedGrid";

type NextFocus = Readonly<{ from: number; to: number }>;

const hasFace = (groups: readonly CompletePersonFace[], faceId: number) =>
  groups.some(group => group.faces.some(face => !face.isTemp && face.id === faceId));

export function useFaceFocus(
  container: RefObject<HTMLElement | null>,
  scrollToFace: (faceId: number) => void,
  groups: readonly CompletePersonFace[]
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

  useLayoutEffect(() => {
    const pending = nextFocus.current;
    if (!pending || hasFace(groups, pending.from)) return;
    nextFocus.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && !container.current?.contains(active)) return;
    if (hasFace(groups, pending.to)) focusFace(pending.to);
  }, [groups, focusFace, container]);

  return { focusFace, answered };
}
