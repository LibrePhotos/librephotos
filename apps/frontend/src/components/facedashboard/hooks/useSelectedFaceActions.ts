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

/**
 * Delete, Restore, Not this person and Label faces on the selected faces: the faces are pending
 * while the request runs and leave the selection once the server took it. A failed request keeps
 * them selected, so the action can be tried again.
 */
export function useSelectedFaceActions(
  selectedFaces: readonly FaceSelection[],
  dropFaces: (faceIds: readonly number[]) => void,
  track: FaceActionsState["track"]
) {
  const settleEach = useSettleEach();
  const { mutateAsync: deleteFaces } = useDeleteFacesMutation();
  const { mutateAsync: setFacesPersonLabel } = useSetFacesPersonLabelMutation();
  const { mutateAsync: restoreFaces } = useRestoreFacesMutation();

  const send = useCallback(
    (faces: readonly FaceSelection[], request: (faceIds: number[], callbacks: Callbacks) => void) => {
      if (faces.length === 0) return;
      const faceIds = faces.map(face => face.face_id);
      request(
        faceIds,
        track(faceIds, () => dropFaces(faceIds))
      );
    },
    [track, dropFaces]
  );

  return useMemo(
    () => ({
      deleteSelected: () =>
        send(selectedFaces, (faceIds, callbacks) => settleEach(deleteFaces, { faceIds }, callbacks)),
      // The Deleted tab's Restore (#127)
      restoreSelected: () =>
        send(selectedFaces, (faceIds, callbacks) => settleEach(restoreFaces, { faceIds }, callbacks)),
      rejectSelected: () =>
        send(selectedFaces, (faceIds, callbacks) =>
          settleEach(setFacesPersonLabel, { faceIds, personName: UNKNOWN_PERSON_NAME }, callbacks)
        ),
      confirm: (plan: ConfirmPlan) => {
        for (const person of plan.people) {
          const faces = selectedFaces.filter(face => person.faceIds.includes(face.face_id));
          send(faces, (faceIds, callbacks) =>
            settleEach(setFacesPersonLabel, { faceIds, personName: person.name }, callbacks)
          );
        }
      },
      confirmFaces: (faceIds: number[], personName: string) => {
        if (faceIds.length === 0) return;
        settleEach(
          setFacesPersonLabel,
          { faceIds, personName },
          track(faceIds, () => dropFaces(faceIds))
        );
      },
      /** The Label faces dialog: the selection, or a cluster's faces ("Add a name"). */
      label: (faces: readonly FaceSelection[], personName: string) =>
        send(faces, (faceIds, callbacks) => settleEach(setFacesPersonLabel, { faceIds, personName }, callbacks)),
    }),
    [send, selectedFaces, deleteFaces, restoreFaces, setFacesPersonLabel, settleEach, track, dropFaces]
  );
}
