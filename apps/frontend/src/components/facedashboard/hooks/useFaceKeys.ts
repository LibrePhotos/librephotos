import { useCallbackRef } from "@mantine/hooks";
import type { FaceActionHandlers } from "../faceActionRules";
import { answersFor } from "../faceActionRules";
import type { FaceKeyHandler } from "../FaceComponent";
import { isArrowKey, neighbourFace } from "../faceNeighbours";
import type { FacesTab } from "../facesTab";
import type { FaceCell, FaceSelection, GridRows } from "./useVirtualizedGrid";

type Options = Readonly<{
  tab: FacesTab;
  rows: GridRows;
  selectedFaces: readonly FaceSelection[];
  pendingFaceIds: ReadonlySet<number>;
  actions: FaceActionHandlers;
  confirmSelection: () => void;
  rejectSelection: () => void;
  showFace: (face: FaceCell) => void;
  focusFace: (faceId: number) => void;
  answered: (face: FaceCell) => void;
}>;

export function useFaceKeys(options: Options): FaceKeyHandler {
  return useCallbackRef<FaceKeyHandler>((event, face, group) => {
    const { tab, rows, selectedFaces, actions, showFace, focusFace } = options;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const onFace = event.target instanceof HTMLElement && event.target.dataset.faceId !== undefined;
    if (isArrowKey(event.key)) {
      const next = onFace ? neighbourFace(rows, face.id, event.key) : undefined;
      if (next) {
        event.preventDefault();
        focusFace(next.id);
      }
      return;
    }
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === "p" || (event.key === "Enter" && onFace)) {
      event.preventDefault();
      showFace(face);
      return;
    }
    if (!group || (key !== "c" && key !== "x") || options.pendingFaceIds.has(face.id)) return;
    const answers = answersFor(tab, group);
    const inSelection = selectedFaces.length > 1 && selectedFaces.some(selected => selected.face_id === face.id);
    event.preventDefault();
    if (inSelection) {
      options.answered(face);
      if (key === "c") options.confirmSelection();
      else if (tab !== "unknown" && tab !== "deleted") options.rejectSelection();
      return;
    }
    if (key === "c" && answers.confirmAs !== null) actions.confirm(face, answers.confirmAs);
    if (key === "x" && answers.reject !== null) actions.rejectMatch(face);
  });
}
