import { UNKNOWN_PERSON_NAME } from "@librephotos/api-client";
import { useCallback, useMemo } from "react";
import {
  useDeleteFacesMutation,
  useRestoreFacesMutation,
  useSetFacesPersonLabelMutation,
} from "../../../api_client/faces";
import { useSettleEach } from "../../../api_client/useSettleEach";
import type { ConfirmPlan } from "../confirmPlan";
import type { FaceActionsState } from "./useFaceActions";
import type { FaceSelection } from "./useVirtualizedGrid";

/** What `track` hands back: the request's callbacks, which only end the faces' pending state. */
type Callbacks = ReturnType<FaceActionsState["track"]>;

const idOf = (face: FaceSelection) => face.face_id;

/**
 * Delete, Restore, Not this person and Label faces on the selected faces: the faces are pending
 * while the request runs and leave the selection once the server took it. A failed request keeps
 * them selected, so the action can be tried again.
 */
export function useSelectedFaceActions(
  selectedFaces: readonly FaceSelection[],
  dropFaces: (faceIds: readonly number[]) => void,
  faceActions: Pick<FaceActionsState, "track" | "pendingFaceIds">
) {
  const { track, pendingFaceIds } = faceActions;
  const settleEach = useSettleEach();
  const { mutateAsync: deleteFaces } = useDeleteFacesMutation();
  const { mutateAsync: setFacesPersonLabel } = useSetFacesPersonLabelMutation();
  const { mutateAsync: restoreFaces } = useRestoreFacesMutation();

  const send = useCallback(
    (faceIds: readonly number[], request: (faceIds: number[], callbacks: Callbacks) => void) => {
      const free = faceIds.filter(id => !pendingFaceIds.has(id));
      if (free.length === 0) return;
      request(
        free,
        track(free, () => dropFaces(free))
      );
    },
    [track, dropFaces, pendingFaceIds]
  );

  return useMemo(() => {
    const selected = selectedFaces.map(idOf);
    const labelAs = (faceIds: readonly number[], personName: string) =>
      send(faceIds, (ids, callbacks) => settleEach(setFacesPersonLabel, { faceIds: ids, personName }, callbacks));
    return {
      deleteSelected: () => send(selected, (faceIds, callbacks) => settleEach(deleteFaces, { faceIds }, callbacks)),
      // The Deleted tab's Restore (#127)
      restoreSelected: () => send(selected, (faceIds, callbacks) => settleEach(restoreFaces, { faceIds }, callbacks)),
      rejectSelected: () => labelAs(selected, UNKNOWN_PERSON_NAME),
      confirm: (plan: ConfirmPlan) => plan.people.forEach(person => labelAs(person.faceIds, person.name)),
      confirmFaces: labelAs,
      /** The Label faces dialog: the selection, or a cluster's faces ("Add a name"). */
      label: (faces: readonly FaceSelection[], personName: string) => labelAs(faces.map(idOf), personName),
    };
  }, [send, selectedFaces, deleteFaces, restoreFaces, setFacesPersonLabel, settleEach]);
}
