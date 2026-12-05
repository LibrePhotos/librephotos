import type { FaceAnalysisMethod } from "@librephotos/api-client";
import { useCallbackRef } from "@mantine/hooks";
import { useMemo } from "react";
import type { MouseEvent, RefObject } from "react";
import type { CompletePersonFace, PersonFace } from "../../../api_client/faces/types";
import { confirmPlan } from "../confirmPlan";
import { answersFor } from "../faceActionRules";
import type { FaceActionHandlers } from "../faceActionRules";
import type { FacesTab } from "../facesTab";
import type { SingleFace } from "../SelectionToolbar";
import type { FaceActionsState } from "./useFaceActions";
import type { FaceGroupPage } from "./useFaceDataFetching";
import { useFaceFocus } from "./useFaceFocus";
import { useFaceKeys } from "./useFaceKeys";
import { useFaceLightbox } from "./useFaceLightbox";
import { useGroupLoads } from "./useGroupLoads";
import type { useSelectedFaceActions } from "./useSelectedFaceActions";
import type { FaceCell, FaceSelection, GridRows } from "./useVirtualizedGrid";

type Options = Readonly<{
  tab: FacesTab;
  method: FaceAnalysisMethod;
  scope: string;
  groups: readonly CompletePersonFace[];
  rows: GridRows;
  container: RefObject<HTMLElement | null>;
  scrollToFace: (faceId: number) => void;
  faceActions: Pick<FaceActionsState, "actions" | "pendingFaceIds" | "sendMark" | "sentSince">;
  selectedFaces: readonly FaceSelection[];
  dropFaces: (faceIds: readonly number[]) => void;
  selectionVersion: number;
  addToSelection: (faces: readonly FaceSelection[], atVersion: number) => void;
  selection: ReturnType<typeof useSelectedFaceActions>;
  requestPages: (pages: FaceGroupPage[]) => void;
  facesOf: (page: Omit<FaceGroupPage, "page">, faceCount: number) => Promise<PersonFace[]>;
}>;

function groupOfFace(groups: readonly CompletePersonFace[], faceId: number): CompletePersonFace | undefined {
  return groups.find(group => group.faces.some(face => !face.isTemp && face.id === faceId));
}

export function useFaceAnswers(options: Options) {
  const { tab, method, scope, groups, rows, container, scrollToFace, faceActions, selectedFaces, dropFaces } = options;
  const { selection, requestPages } = options;
  const { focusFace, answered } = useFaceFocus(container, scrollToFace, groups);
  const plain = faceActions.actions;

  const actions = useMemo<FaceActionHandlers>(() => {
    const answering = (face: FaceCell) => {
      answered(face);
      dropFaces([face.id]);
    };
    return {
      ...plain,
      confirm: (face, personName) => {
        answering(face);
        plain.confirm(face, personName);
      },
      rejectMatch: face => {
        answering(face);
        plain.rejectMatch(face);
      },
      restore: face => {
        answering(face);
        plain.restore(face);
      },
    };
  }, [plain, answered, dropFaces]);

  const lightbox = useFaceLightbox({
    tab,
    method,
    scope,
    groups,
    pendingFaceIds: faceActions.pendingFaceIds,
    actions,
    requestPages,
    focusFace,
  });

  const plan = useMemo(
    () =>
      confirmPlan(
        selectedFaces.filter(face => !faceActions.pendingFaceIds.has(face.face_id)),
        groups,
        tab
      ),
    [selectedFaces, faceActions.pendingFaceIds, groups, tab]
  );

  const confirmSelection = useCallbackRef(() => selection.confirm(plan));

  const onKey = useFaceKeys({
    tab,
    rows,
    selectedFaces,
    pendingFaceIds: faceActions.pendingFaceIds,
    actions,
    confirmSelection,
    rejectSelection: selection.rejectSelected,
    showFace: face => lightbox.show(face.id),
    focusFace,
    answered,
  });

  const showClick = useCallbackRef((_event: MouseEvent, face: FaceCell) => lightbox.show(face.id));

  const groupLoads = useGroupLoads({
    tab,
    method,
    scope,
    faceActions,
    facesOf: options.facesOf,
    selectionVersion: options.selectionVersion,
    addToSelection: options.addToSelection,
    confirmFaces: selection.confirmFaces,
  });

  const only = selectedFaces.length === 1 ? selectedFaces[0] : undefined;
  const onlyGroup = only && groupOfFace(groups, only.face_id);
  const single: SingleFace | null =
    only && onlyGroup ? { answers: answersFor(tab, onlyGroup), showPhoto: () => lightbox.show(only.face_id) } : null;

  return { actions, lightbox, plan, single, confirmSelection, onKey, showClick, groupLoads };
}
